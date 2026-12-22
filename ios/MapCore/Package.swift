// swift-tools-version: 5.9
import PackageDescription

// The parts of the app that need neither a screen nor a GPS: the server client, closures, route geometry and
// the guard that blocks other hosts. It has no dependencies and also builds on Linux.
let package = Package(
    name: "MapCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "MapCore", targets: ["MapCore"])],
    targets: [
        .target(name: "MapCore"),
        .testTarget(name: "MapCoreTests", dependencies: ["MapCore"]),
    ]
)
