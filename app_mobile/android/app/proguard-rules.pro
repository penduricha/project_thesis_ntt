# Flutter Wrapper & Dart VM Keep Rules
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.util.** { *; }
-keep class io.flutter.view.** { *; }
-keep class io.flutter.embedding.** { *; }
-keep class io.flutter.embedding.engine.** { *; }
-keep class io.flutter.plugin.common.** { *; }

# Keep App Models & Serialization logic
-keep class com.example.my_flutter_app.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Flutter Secure Storage & Local Auth Keep Rules
-keep class com.it_nomads.fluttersecurestorage.** { *; }
-keep class io.flutter.plugins.localauth.** { *; }
