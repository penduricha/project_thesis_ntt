package com.example.my_flutter_app

import android.annotation.SuppressLint
import android.content.pm.ApplicationInfo
import android.os.Build
import android.os.Debug
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

/**
 * Cầu nối native cho hai service bảo mật phía Dart.
 *
 * Bối cảnh (FL-05): [ScreenSecurityService] và [SecurityHardeningService] đã được gọi từ
 * Dart (settings, splash, app-tab-bar) nhưng MainActivity rỗng nên mọi invoke rơi vào
 * `MissingPluginException` và bị nuốt/im lặng — tức là "chống chụp màn hình" chỉ tồn tại
 * trên giấy. Hai handler dưới đây làm chúng chạy thật.
 *
 * iOS: [AppDelegate.swift] chưa có handler tương ứng; phía Dart đã bắt MissingPluginException
 * nên app vẫn chạy, chỉ là FLAG_SECURE (không có trên iOS) và root-detect không áp dụng.
 * Trên iOS cần ` UITextField.isSecureTextEntry`/privacy screen riêng — để roadmap.
 */
class MainActivity : FlutterActivity() {

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            SCREEN_SECURITY_CHANNEL
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "enableSecure" -> {
                    // FLAG_SECURE chặn screenshot/screen-record và làm mờ nội dung trong
                    // Recents — cần thiết cho màn hình câu hỏi và mã TOTP.
                    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                    result.success(true)
                }
                "disableSecure" -> {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                    result.success(true)
                }
                else -> result.notImplemented()
            }
        }

        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            SECURITY_HARDENING_CHANNEL
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "checkIntegrity" -> result.success(
                    mapOf(
                        "isRooted" to looksRooted(),
                        "isJailbroken" to false, // không áp dụng Android
                        "isDebuggerAttached" to Debug.isDebuggerConnected(),
                        "isDebuggable" to isDebuggableBuild()
                    )
                )
                else -> result.notImplemented()
            }
        }
    }

    /**
     * Heuristic root detection — đủ để chặn script/toolkit phổ thông, KHÔNG phải cam kết
     * an toàn tuyệt đối (Magisk Hide/Zygisk qua mặt được). Ghi rõ giới hạn này trong đồ án;
     * nếu cần bằng chứng mạnh thì dùng Play Integrity API (server verify nonce).
     */
    @SuppressLint("DenyListedApi")
    private fun looksRooted(): Boolean {
        if (Build.TAGS != null && Build.TAGS!!.contains("test-keys")) return true
        for (path in SU_PATHS) {
            try {
                if (File(path).exists()) return true
            } catch (_: SecurityException) {
                // Một số ROM chặn stat() — bỏ qua, không vội kết luận là rooted.
            }
        }
        return suOnPath()
    }

    /** `which su` trả đường dẫn => có binary su trong PATH. Lỗi/nghi ngờ đều coi là không. */
    private fun suOnPath(): Boolean {
        var process: Process? = null
        return try {
            process = Runtime.getRuntime().exec(arrayOf("which", "su"))
            val output = process.inputStream.bufferedReader().use { it.readText() }.trim()
            process.waitFor() == 0 && output.isNotEmpty()
        } catch (_: Exception) {
            false
        } finally {
            process?.destroy()
        }
    }

    private fun isDebuggableBuild(): Boolean =
        (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

    companion object {
        private const val SCREEN_SECURITY_CHANNEL = "app_mobile/screen_security"
        private const val SECURITY_HARDENING_CHANNEL = "app_mobile/security_hardening"
        private val SU_PATHS = listOf(
            "/system/bin/su",
            "/system/xbin/su",
            "/sbin/su",
            "/su/bin/su",
            "/data/local/bin/su",
            "/system/app/Superuser.apk",
            "/system/sd/xbin/su"
        )
    }
}
