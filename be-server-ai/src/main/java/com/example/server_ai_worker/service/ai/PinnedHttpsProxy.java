package com.example.server_ai_worker.service.ai;

import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Per-request loopback CONNECT relay. The JDK HttpClient retains the original
 * hostname for TLS SNI and certificate verification, while this relay connects
 * the TCP socket to one of the already-vetted InetAddresses instead of resolving
 * DNS again. It is bound only to loopback and accepts only the expected
 * CONNECT authority.
 */
final class PinnedHttpsProxy implements AutoCloseable {
    private static final int MAX_CONNECT_HEADERS = 16 * 1024;
    private static final int CONNECT_READ_TIMEOUT_MS = 5_000;
    static final int MAX_PINNED_ADDRESSES = 16;

    private final ServerSocket server;
    private final InetAddress bindAddress;
    private final String expectedAuthority;
    private final InetAddress[] pinnedAddresses;
    private final int destinationPort;
    private final int connectTimeoutMs;
    private final Set<Socket> sockets = ConcurrentHashMap.newKeySet();
    private final AtomicBoolean closed = new AtomicBoolean();
    private final Thread acceptThread;

    PinnedHttpsProxy(String expectedHost, int destinationPort, InetAddress[] pinnedAddresses,
                     Duration connectTimeout) throws IOException {
        if (expectedHost == null || expectedHost.isBlank() || destinationPort < 1 || destinationPort > 65535
                || pinnedAddresses == null || pinnedAddresses.length == 0
                || pinnedAddresses.length > MAX_PINNED_ADDRESSES) {
            throw new IllegalArgumentException("Pinned HTTPS proxy target is invalid");
        }
        for (InetAddress address : pinnedAddresses) {
            if (address == null) throw new IllegalArgumentException("Pinned HTTPS proxy address is invalid");
        }
        this.expectedAuthority = authority(expectedHost, destinationPort);
        this.pinnedAddresses = pinnedAddresses.clone();
        this.destinationPort = destinationPort;
        this.connectTimeoutMs = toTimeoutMillis(connectTimeout);
        this.bindAddress = InetAddress.getLoopbackAddress();
        this.server = openServerSocket(bindAddress);
        this.acceptThread = new Thread(this::acceptLoop, "ai-pinned-connect-relay");
        this.acceptThread.setDaemon(true);
        try {
            this.acceptThread.start();
        } catch (RuntimeException | Error e) {
            try { this.server.close(); } catch (IOException ignored) { }
            throw e;
        }
    }

    private static ServerSocket openServerSocket(InetAddress bindAddress) throws IOException {
        ServerSocket socket = new ServerSocket();
        try {
            socket.setReuseAddress(false);
            socket.bind(new InetSocketAddress(bindAddress, 0), 4);
            return socket;
        } catch (IOException | RuntimeException e) {
            try { socket.close(); } catch (IOException ignored) { }
            throw e;
        }
    }

    InetSocketAddress proxyAddress() {
        return new InetSocketAddress(bindAddress, server.getLocalPort());
    }

    private static int toTimeoutMillis(Duration timeout) {
        if (timeout == null) return CONNECT_READ_TIMEOUT_MS;
        long millis;
        try { millis = timeout.toMillis(); }
        catch (ArithmeticException ignored) { millis = Integer.MAX_VALUE; }
        return (int) Math.max(1, Math.min(Integer.MAX_VALUE, millis));
    }

    private static String authority(String host, int port) {
        String normalized = host.trim().toLowerCase(java.util.Locale.ROOT);
        if (normalized.indexOf('\r') >= 0 || normalized.indexOf('\n') >= 0 || normalized.indexOf('@') >= 0) {
            throw new IllegalArgumentException("Pinned HTTPS proxy hostname is invalid");
        }
        if (normalized.indexOf(':') >= 0 && !(normalized.startsWith("[") && normalized.endsWith("]"))) {
            normalized = "[" + normalized + "]";
        }
        return normalized + ":" + port;
    }

    private void acceptLoop() {
        while (!closed.get()) {
            try {
                Socket client = server.accept();
                if (closed.get()) {
                    closeQuietly(client);
                    return;
                }
                sockets.add(client);
                if (closed.get()) {
                    closeSocket(client);
                    return;
                }
                try {
                    Thread handler = new Thread(() -> handle(client), "ai-pinned-connect-handler");
                    handler.setDaemon(true);
                    handler.start();
                } catch (RuntimeException | Error e) {
                    close();
                    throw e;
                }
            } catch (IOException e) {
                if (!closed.get()) close();
                return;
            }
        }
    }

    private void handle(Socket client) {
        Socket upstream = null;
        boolean tunnelEstablished = false;
        try {
            client.setSoTimeout(CONNECT_READ_TIMEOUT_MS);
            InputStream input = client.getInputStream();
            int[] headerBytes = {0};
            String requestLine = readCrlfLine(input, headerBytes);
            String[] parts = requestLine.split(" ", 3);
            if (parts.length != 3 || !"CONNECT".equals(parts[0]) ||
                    !("HTTP/1.1".equals(parts[2]) || "HTTP/1.0".equals(parts[2]))) {
                writeProxyStatus(client, "405 Method Not Allowed");
                return;
            }
            String line;
            do {
                line = readCrlfLine(input, headerBytes);
            } while (!line.isEmpty());

            if (!expectedAuthority.equalsIgnoreCase(parts[1])) {
                writeProxyStatus(client, "403 Forbidden");
                return;
            }

            upstream = connectPinnedUpstream();
            client.setSoTimeout(0);
            OutputStream clientOutput = client.getOutputStream();
            clientOutput.write("HTTP/1.1 200 Connection Established\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
            clientOutput.flush();

            startPump(client, upstream);
            startPump(upstream, client);
            tunnelEstablished = true;
            upstream = null; // Pumps own both sockets until the caller closes this relay.
        } catch (IOException e) {
            writeProxyStatus(client, "502 Bad Gateway");
        } finally {
            if (upstream != null) closeSocket(upstream);
            // Rejected/failed CONNECTs are closed; successful sockets stay registered for relay.close().
            if (!tunnelEstablished) closeSocket(client);
        }
    }

    private Socket connectPinnedUpstream() throws IOException {
        long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(connectTimeoutMs);
        int perAddressTimeoutMs = Math.max(1, connectTimeoutMs / pinnedAddresses.length);
        IOException lastFailure = null;
        for (InetAddress address : pinnedAddresses) {
            if (closed.get()) throw new IOException("Pinned HTTPS relay is closed");
            long remainingNanos = deadline - System.nanoTime();
            if (remainingNanos <= 0) break;
            int remainingMillis = (int) Math.max(1, Math.min(perAddressTimeoutMs,
                    TimeUnit.NANOSECONDS.toMillis(remainingNanos)));
            Socket candidate = new Socket();
            sockets.add(candidate);
            if (closed.get()) {
                closeSocket(candidate);
                throw new IOException("Pinned HTTPS relay is closed");
            }
            try {
                candidate.setTcpNoDelay(true);
                candidate.connect(new InetSocketAddress(address, destinationPort), remainingMillis);
                candidate.setSoTimeout(0);
                return candidate;
            } catch (IOException e) {
                closeSocket(candidate);
                lastFailure = e;
            }
        }
        if (lastFailure != null) throw lastFailure;
        throw new IOException("Pinned HTTPS destinations did not connect before the timeout");
    }

    /* The socket's output shutdown marks a half-close without breaking the reverse stream. */
    private static void startPump(Socket source, Socket destination) {
        Thread pump = new Thread(() -> {
            try {
                InputStream input = source.getInputStream();
                OutputStream output = destination.getOutputStream();
                byte[] buffer = new byte[16 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    output.flush();
                }
                destination.shutdownOutput();
            } catch (IOException ignored) {
                closeQuietly(source);
                closeQuietly(destination);
            }
        }, "ai-pinned-connect-pump");
        pump.setDaemon(true);
        pump.start();
    }

    private static String readCrlfLine(InputStream input, int[] totalBytes) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        while (true) {
            int value = input.read();
            if (value < 0) throw new EOFException("Incomplete CONNECT request");
            totalBytes[0]++;
            if (totalBytes[0] > MAX_CONNECT_HEADERS) throw new IOException("CONNECT headers exceed limit");
            if (value == '\r') {
                int lf = input.read();
                if (lf != '\n') throw new IOException("Malformed CONNECT line ending");
                totalBytes[0]++;
                if (totalBytes[0] > MAX_CONNECT_HEADERS) throw new IOException("CONNECT headers exceed limit");
                return line.toString(StandardCharsets.ISO_8859_1);
            }
            if (value == '\n' || value == 0) throw new IOException("Malformed CONNECT header");
            line.write(value);
        }
    }

    private static void writeProxyStatus(Socket client, String status) {
        try {
            OutputStream output = client.getOutputStream();
            output.write(("HTTP/1.1 " + status + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
                    .getBytes(StandardCharsets.ISO_8859_1));
            output.flush();
        } catch (IOException ignored) { }
    }

    private void closeSocket(Socket socket) {
        sockets.remove(socket);
        closeQuietly(socket);
    }

    private static void closeQuietly(Socket socket) {
        try { socket.close(); } catch (IOException ignored) { }
    }

    @Override
    public void close() {
        if (!closed.compareAndSet(false, true)) return;
        try { server.close(); } catch (IOException ignored) { }
        sockets.forEach(PinnedHttpsProxy::closeQuietly);
        sockets.clear();
        acceptThread.interrupt();
    }
}
