plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.njwealth.wealthgenix"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.njwealth.wealthgenix"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // Two flavors of the same app (lib/core/flavor.dart reads the name):
    //   flutter run --flavor nj     NJ presentation: everything, for pitching to NJ
    //   flutter run --flavor user   real users: the investor product only
    // They install side by side: the NJ build has its own app id and name.
    flavorDimensions += "audience"
    productFlavors {
        create("nj") {
            dimension = "audience"
            applicationIdSuffix = ".njdemo"
            versionNameSuffix = "-nj"
            resValue("string", "app_name", "WealthGenix NJ Demo")
        }
        create("user") {
            dimension = "audience"
            resValue("string", "app_name", "NJ WealthGenix")
        }
    }

    buildTypes {
        release {
            // TODO: Add your own signing config for the release build.
            // Signing with the debug keys for now, so `flutter run --release` works.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

flutter {
    source = "../.."
}
