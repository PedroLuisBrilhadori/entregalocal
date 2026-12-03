plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.kotlin.cocoapods)
    alias(libs.plugins.android.library)
}

android {
    namespace = "br.com.entregalocal.shared"
    compileSdk = 35
    defaultConfig { minSdk = 26 }
}

kotlin {
    androidTarget()
    iosX64()
    iosArm64()
    // jvm to run policy tests quickly on the host (gradle :shared:jvmTest)
    jvm()

    // iOS app consumes this module via CocoaPods (pod 'shared') — podspec
    // generated here; integration steps in ios/README.md
    cocoapods {
        version = "0.1.0"
        summary = "entregalocal shared — tracking policy + domain + API client"
        homepage = "https://github.com/PedroLuisBrilhadori"
        ios.deploymentTarget = "16.0"
        framework {
            baseName = "shared"
            isStatic = true
        }
    }

    sourceSets {
        commonMain.dependencies {
            implementation(libs.coroutines.core)
            implementation(libs.serialization.json)
            implementation(libs.ktor.client.core)
            implementation(libs.ktor.client.content.negotiation)
            implementation(libs.ktor.serialization.json)
        }
        commonTest.dependencies {
            implementation(libs.kotlin.test)
        }
        androidMain.dependencies {
            implementation(libs.ktor.client.okhttp)
        }
        iosMain.dependencies {
            implementation(libs.ktor.client.darwin)
        }
    }
}
