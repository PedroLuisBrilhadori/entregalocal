import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "br.com.entregalocal.motoboy"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.com.entregalocal.motoboy"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    // Skeleton: minify disabled. When enabled, review keep rules for
    // shared @Serializable classes (DTOs are the contract with the NestJS API).
    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    buildFeatures {
        compose = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_11)
    }
}

dependencies {
    implementation(project(":shared"))

    // Real tracking (§5): FusedLocationProvider + Geofencing + ActivityRecognition
    implementation("com.google.android.gms:play-services-location:21.3.0")
    // NotificationCompat/ContextCompat for the foreground service (LOW channel + notification)
    implementation("androidx.core:core-ktx:1.15.0")
    // ApiClient constructor (shared) exposes HttpClient as default arg —
    // implementation in shared does not leak to compile classpath here
    implementation(libs.ktor.client.core)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.coroutines.android)
}

