import Foundation

/// Distances the way a driver reads them: rounded more the farther away they are.
public enum DistanceText {
    public static func string(metres: Double, miles: Bool, locale: Locale = .current) -> String {
        let metres = max(metres, 0)
        if miles {
            let feet = metres * 3.28084
            if feet < 1000 { return "\(rounded(feet, to: feet < 100 ? 10 : 50)) ft" }
            return "\(number(metres / 1609.344, locale)) mi"
        }
        if metres < 975 { return "\(rounded(metres, to: metres < 100 ? 10 : 50)) m" }
        return "\(number(metres / 1000, locale)) km"
    }

    private static func rounded(_ value: Double, to step: Double) -> Int { Int((value / step).rounded() * step) }

    private static func number(_ value: Double, _ locale: Locale) -> String {
        String(format: value < 9.95 ? "%.1f" : "%.0f", locale: locale, value)
    }
}
