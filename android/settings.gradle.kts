pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "map-android"

include(":core")

// `core` is plain Kotlin. `./gradlew -PcoreOnly=true :core:test` runs its tests on a machine that has
// no Android SDK and can't reach Google's Maven repository.
if (providers.gradleProperty("coreOnly").orNull != "true") {
    include(":app")
}
