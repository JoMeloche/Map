import Foundation

/// The drawing commands of an SVG path, with every position absolute and every arc turned into curves.
///
/// Enough for the marker symbols in `themes.json`: move, line, cubic curve, arc and close.
public struct VectorPath: Hashable, Sendable {
    public struct Point: Hashable, Sendable {
        public var x, y: Double

        public init(_ x: Double, _ y: Double) {
            self.x = x
            self.y = y
        }
    }

    public enum Element: Hashable, Sendable {
        case move(Point), line(Point), curve(Point, Point, to: Point), close
    }

    public private(set) var elements: [Element] = []

    /// Nil if the text isn't a path, or uses a command that isn't supported.
    public init?(svg: String) {
        var scanner = PathScanner(svg)
        var here = Point(0, 0), start = Point(0, 0)
        guard var command = scanner.command(), command == "M" || command == "m" else { return nil }
        while true {
            let isRelative = command.isLowercase
            func point() -> Point? {
                guard let x = scanner.number(), let y = scanner.number() else { return nil }
                return isRelative ? Point(here.x + x, here.y + y) : Point(x, y)
            }
            switch command.uppercased() {
            case "M":
                guard let to = point() else { return nil }
                elements.append(.move(to))
                here = to
                start = to
                // More positions after a move are lines.
                command = isRelative ? "l" : "L"
            case "L":
                guard let to = point() else { return nil }
                elements.append(.line(to))
                here = to
            case "H":
                guard let x = scanner.number() else { return nil }
                here.x = isRelative ? here.x + x : x
                elements.append(.line(here))
            case "V":
                guard let y = scanner.number() else { return nil }
                here.y = isRelative ? here.y + y : y
                elements.append(.line(here))
            case "C":
                guard let first = point(), let second = point(), let to = point() else { return nil }
                elements.append(.curve(first, second, to: to))
                here = to
            case "A":
                guard let rx = scanner.number(), let ry = scanner.number(), let turn = scanner.number(),
                      let isLarge = scanner.flag(), let isClockwise = scanner.flag(), let to = point()
                else { return nil }
                elements += Self.arc(
                    from: here, to: to, rx: abs(rx), ry: abs(ry), turn: turn * .pi / 180,
                    isLarge: isLarge, isClockwise: isClockwise
                )
                here = to
            case "Z":
                elements.append(.close)
                here = start
            default: return nil
            }
            if let next = scanner.command() {
                command = next
            } else if scanner.isAtEnd {
                return
            } else if command == "Z" || command == "z" {
                return nil
            }
        }
    }

    /// Follows the notes on arcs in the SVG standard (appendix B.2.4), then draws each quarter turn as one curve.
    private static func arc(
        from: Point, to: Point, rx: Double, ry: Double, turn: Double, isLarge: Bool, isClockwise: Bool
    ) -> [Element] {
        if from == to { return [] }
        if rx == 0 || ry == 0 { return [.line(to)] }
        let (cosine, sine) = (cos(turn), sin(turn))
        let dx = (from.x - to.x) / 2, dy = (from.y - to.y) / 2
        let x = cosine * dx + sine * dy, y = cosine * dy - sine * dx
        // An ellipse that is too small to reach grows until it does.
        let reach = x * x / (rx * rx) + y * y / (ry * ry)
        let growth = max(1, reach.squareRoot())
        let rx = rx * growth, ry = ry * growth

        let part = rx * rx * y * y + ry * ry * x * x
        var factor = (max(0, rx * rx * ry * ry - part) / part).squareRoot()
        if isLarge == isClockwise { factor = -factor }
        let cx = factor * rx * y / ry, cy = -factor * ry * x / rx
        let centre = Point(
            cosine * cx - sine * cy + (from.x + to.x) / 2, sine * cx + cosine * cy + (from.y + to.y) / 2
        )

        let begin = atan2((y - cy) / ry, (x - cx) / rx)
        var sweep = atan2((-y - cy) / ry, (-x - cx) / rx) - begin
        if isClockwise, sweep < 0 { sweep += 2 * .pi }
        if !isClockwise, sweep > 0 { sweep -= 2 * .pi }

        let count = max(1, Int((abs(sweep) / (.pi / 2) - 1e-9).rounded(.up)))
        let step = sweep / Double(count)
        let handle = 4 / 3 * tan(step / 4)
        func place(_ x: Double, _ y: Double) -> Point {
            Point(centre.x + cosine * rx * x - sine * ry * y, centre.y + sine * rx * x + cosine * ry * y)
        }
        return (0 ..< count).map { index in
            let a = begin + step * Double(index), b = a + step
            return .curve(
                place(cos(a) - handle * sin(a), sin(a) + handle * cos(a)),
                place(cos(b) + handle * sin(b), sin(b) - handle * cos(b)),
                to: index == count - 1 ? to : place(cos(b), sin(b))
            )
        }
    }
}

private struct PathScanner {
    private let text: [Character]
    private var index = 0

    init(_ text: String) { self.text = Array(text) }

    var isAtEnd: Bool { index == text.count }

    private mutating func skipSeparators() {
        while index < text.count, text[index] == " " || text[index] == "," || text[index].isNewline { index += 1 }
    }

    mutating func command() -> Character? {
        skipSeparators()
        guard index < text.count, text[index].isLetter else { return nil }
        index += 1
        return text[index - 1]
    }

    /// Numbers can touch, as in `1-3` and `.5.5`.
    mutating func number() -> Double? {
        skipSeparators()
        let start = index
        if index < text.count, text[index] == "-" || text[index] == "+" { index += 1 }
        var hasPoint = false
        while index < text.count, text[index].isASCII, text[index].isNumber || (text[index] == "." && !hasPoint) {
            if text[index] == "." { hasPoint = true }
            index += 1
        }
        return Double(String(text[start ..< index]))
    }

    /// One digit, which can touch the next number.
    mutating func flag() -> Bool? {
        skipSeparators()
        guard index < text.count, text[index] == "0" || text[index] == "1" else { return nil }
        index += 1
        return text[index - 1] == "1"
    }
}
