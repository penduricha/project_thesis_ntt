package com.example.server_ai_worker.service.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;

class PinnedHttpsProxyTest {

    @Test
    void connectsToPinnedAddressAndRelaysOnlyTheExpectedAuthority() throws Exception {
        InetAddress loopback = InetAddress.getLoopbackAddress();
        InetAddress unreachableLoopback = InetAddress.getByName("127.0.0.2");
        try (ServerSocket destination = new ServerSocket()) {
            destination.bind(new InetSocketAddress(loopback, 0));
            int port = destination.getLocalPort();
            AtomicReference<Throwable> serverFailure = new AtomicReference<>();
            Thread echoServer = new Thread(() -> {
                try (Socket upstream = destination.accept()) {
                    byte[] request = upstream.getInputStream().readNBytes(4);
                    if (!"ping".equals(new String(request, StandardCharsets.US_ASCII))) {
                        throw new AssertionError("unexpected tunneled request bytes");
                    }
                    upstream.getOutputStream().write("pong".getBytes(StandardCharsets.US_ASCII));
                    upstream.getOutputStream().flush();
                } catch (Throwable e) {
                    serverFailure.set(e);
                }
            }, "pinned-proxy-test-echo");
            echoServer.setDaemon(true);
            echoServer.start();

            try (PinnedHttpsProxy proxy = new PinnedHttpsProxy(
                    "node.trycloudflare.com", port, new InetAddress[] { unreachableLoopback, loopback },
                    Duration.ofSeconds(2));
                 Socket client = new Socket()) {
                client.connect(proxy.proxyAddress(), 2_000);
                client.setSoTimeout(3_000);
                String authority = "node.trycloudflare.com:" + port;
                OutputStream output = client.getOutputStream();
                output.write(("CONNECT " + authority + " HTTP/1.1\r\nHost: " + authority + "\r\n\r\n")
                        .getBytes(StandardCharsets.ISO_8859_1));
                output.flush();

                InputStream input = client.getInputStream();
                assertEquals("HTTP/1.1 200 Connection Established", readLine(input));
                assertEquals("", readLine(input));
                output.write("ping".getBytes(StandardCharsets.US_ASCII));
                output.flush();
                assertEquals("pong", new String(input.readNBytes(4), StandardCharsets.US_ASCII));
            }

            echoServer.join(3_000);
            assertFalse(echoServer.isAlive(), "loopback relay test server should finish");
            assertNull(serverFailure.get());
        }
    }

    @Test
    void closesTheAcceptedClientWhenThePinnedDestinationCannotConnect() throws Exception {
        InetAddress loopback = InetAddress.getLoopbackAddress();
        int unusedPort;
        try (ServerSocket reservation = new ServerSocket()) {
            reservation.bind(new InetSocketAddress(loopback, 0));
            unusedPort = reservation.getLocalPort();
        }

        try (PinnedHttpsProxy proxy = new PinnedHttpsProxy(
                    "node.trycloudflare.com", unusedPort, new InetAddress[] { loopback }, Duration.ofMillis(500));
             Socket client = new Socket()) {
            client.connect(proxy.proxyAddress(), 2_000);
            client.setSoTimeout(2_000);
            String authority = "node.trycloudflare.com:" + unusedPort;
            client.getOutputStream().write(("CONNECT " + authority + " HTTP/1.1\r\nHost: " + authority +
                    "\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
            client.getOutputStream().flush();

            InputStream response = client.getInputStream();
            assertEquals("HTTP/1.1 502 Bad Gateway", readLine(response));
            assertEquals("Connection: close", readLine(response));
            assertEquals("Content-Length: 0", readLine(response));
            assertEquals("", readLine(response));
            assertEquals(-1, response.read(), "failed CONNECT must close the accepted client socket");
        }
    }

    @Test
    void closeTerminatesBothSidesOfAnEstablishedTunnel() throws Exception {
        InetAddress loopback = InetAddress.getLoopbackAddress();
        try (ServerSocket destination = new ServerSocket()) {
            destination.bind(new InetSocketAddress(loopback, 0));
            destination.setSoTimeout(2_000);
            int port = destination.getLocalPort();
            try (PinnedHttpsProxy proxy = new PinnedHttpsProxy(
                        "node.trycloudflare.com", port, new InetAddress[] { loopback }, Duration.ofSeconds(2));
                 Socket client = new Socket()) {
                client.connect(proxy.proxyAddress(), 2_000);
                client.setSoTimeout(2_000);
                String authority = "node.trycloudflare.com:" + port;
                client.getOutputStream().write(("CONNECT " + authority + " HTTP/1.1\r\nHost: " + authority +
                        "\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                client.getOutputStream().flush();

                InputStream clientInput = client.getInputStream();
                assertEquals("HTTP/1.1 200 Connection Established", readLine(clientInput));
                assertEquals("", readLine(clientInput));
                try (Socket upstream = destination.accept()) {
                    upstream.setSoTimeout(2_000);
                    proxy.close();
                    assertEquals(-1, clientInput.read(), "relay close must close the HTTP client side");
                    assertEquals(-1, upstream.getInputStream().read(), "relay close must close the pinned socket");
                }
            }
        }
    }

    @Test
    void rejectsAConnectAuthorityDifferentFromThePinnedHostname() throws Exception {
        InetAddress loopback = InetAddress.getLoopbackAddress();
        try (ServerSocket destination = new ServerSocket()) {
            destination.bind(new InetSocketAddress(loopback, 0));
            destination.setSoTimeout(2_000);
            int port = destination.getLocalPort();
            try (PinnedHttpsProxy proxy = new PinnedHttpsProxy(
                    "node.trycloudflare.com", port, new InetAddress[] { loopback }, Duration.ofSeconds(2));
                 Socket client = new Socket()) {
                client.connect(proxy.proxyAddress(), 2_000);
                client.setSoTimeout(2_000);
                String wrongAuthority = "other.trycloudflare.com:" + port;
                client.getOutputStream().write(("CONNECT " + wrongAuthority + " HTTP/1.1\r\nHost: " +
                        wrongAuthority + "\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                client.getOutputStream().flush();
                InputStream response = client.getInputStream();
                assertEquals("HTTP/1.1 403 Forbidden", readLine(response));
                assertEquals("Connection: close", readLine(response));
                assertEquals("Content-Length: 0", readLine(response));
                assertEquals("", readLine(response));
                assertEquals(-1, response.read(), "rejected CONNECT client socket must be closed");
                assertThrows(SocketTimeoutException.class, destination::accept,
                        "authority mismatch must not open a socket to the pinned address");
            }
        }
    }

    private static String readLine(InputStream input) throws Exception {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        while (true) {
            int value = input.read();
            if (value < 0) throw new EOFException("proxy response ended before CRLF");
            if (value == '\r') {
                if (input.read() != '\n') throw new AssertionError("expected CRLF");
                return line.toString(StandardCharsets.ISO_8859_1);
            }
            line.write(value);
        }
    }
}
