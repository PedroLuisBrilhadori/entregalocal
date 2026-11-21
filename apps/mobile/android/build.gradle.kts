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

    // Esqueleto: minify desligado. Quando ligar, revisar keep rules para os
    // @Serializable do shared (DTOs são o contrato com a API NestJS).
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

    // Rastreio real (§5): FusedLocationProvider + Geofencing + ActivityRecognition
    implementation("com.google.android.gms:play-services-location:21.3.0")
    // NotificationCompat/ContextCompat p/ o foreground service (canal LOW + notificação)
    implementation("androidx.core:core-ktx:1.15.0")
    // O construtor do ApiClient (shared) expõe HttpClient como default arg —
    // implementation no shared não vaza p/ compile classpath daqui
    implementation(libs.ktor.client.core)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.coroutines.android)
}
