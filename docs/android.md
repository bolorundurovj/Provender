# Android validation

Build the debug APK with `npm run android:build:debug`. The build includes the production web bundle and syncs it to Capacitor before running Gradle with JDK 21.

For the launcher check, start an API 34 or newer virtual device in Android Studio's Device Manager. For a physical device, enable USB debugging, connect it and approve the debugging computer on the phone. Run `adb devices` and substitute its serial for `SERIAL` below.

```sh
adb -s SERIAL shell getprop ro.build.version.sdk
adb -s SERIAL install -r android/app/build/outputs/apk/debug/app-debug.apk
adb -s SERIAL shell am start -W -n app.provender/.MainActivity
```

Check that the shell displays “Provender” and “A Grocy client for Android and the web.” Return to the launcher, open the app drawer, verify the Provender icon and open the app from it. Record the device, API level, build commit and result on the task. Use a physical phone for camera scanning, secure storage, installer and notification checks when the relevant feature is implemented.
