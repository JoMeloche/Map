import org.gradle.api.artifacts.component.ModuleComponentIdentifier

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

/** The server a release build connects to until the user enters another. Empty means "ask". */
val releaseServer = providers.gradleProperty("mapServer").orElse("")

android {
    namespace = "io.github.jomeloche.map"
    compileSdk = 37

    defaultConfig {
        applicationId = "io.github.jomeloche.map"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
    }

    androidResources {
        localeFilters += listOf("en", "fr")
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            // The emulator's name for the computer it runs on.
            buildConfigField("String", "DEFAULT_SERVER", "\"http://10.0.2.2:8080\"")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            buildConfigField("String", "DEFAULT_SERVER", "\"${releaseServer.get()}\"")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        isCoreLibraryDesugaringEnabled = true
    }

    lint {
        warningsAsErrors = false
        abortOnError = true
        // Dependency updates are a decision for a pull request, not a reason to fail a build.
        disable += listOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable")
    }

    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
}

// MapLibre's default draws with Vulkan and keeps phones without it from installing the app.
configurations.configureEach {
    resolutionStrategy.dependencySubstitution {
        substitute(module("org.maplibre.gl:android-sdk"))
            .using(module(libs.maplibre.android.opengl.get().toString()))
            .because("OpenGL works on every phone the app supports")
    }
}

dependencies {
    implementation(project(":core"))
    implementation(libs.ferrostar.core)
    implementation(libs.ferrostar.ui.compose)
    implementation(libs.ferrostar.ui.maplibre)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.material3)
    implementation(libs.kotlinx.coroutines.android)
    coreLibraryDesugaring(libs.desugar.jdk.libs)
}

/** Fails the build if a library that talks to Google, or reports on users, ends up in the app. */
val checkNoTrackers = tasks.register("checkNoTrackers") {
    group = "verification"
    val forbidden = listOf(
        "com.google.android.gms", "com.google.firebase", "com.google.android.play",
        "com.google.android.libraries", "com.google.mlkit", "com.crashlytics", "io.sentry", "com.mapbox",
    )
    val modules = configurations.named("releaseRuntimeClasspath").flatMap { classpath ->
        classpath.incoming.resolutionResult.rootComponent.map {
            classpath.incoming.resolutionResult.allComponents
                .mapNotNull { component -> (component.id as? ModuleComponentIdentifier)?.displayName }
        }
    }
    inputs.property("modules", modules)
    doLast {
        val found = modules.get().filter { module -> forbidden.any { module.startsWith("$it:") || module.startsWith("$it.") } }
        check(found.isEmpty()) { "These libraries must not be in the app: $found" }
        check(modules.get().size > 20) { "Expected to see the app's dependencies, found ${modules.get()}" }
    }
}

tasks.named("check") { dependsOn(checkNoTrackers) }
