import XCTest
@testable import iGeo

final class GeoTests: XCTestCase {
    private let prague = Geo.Point(lat: 50.0875, lon: 14.4213)

    func testDistanceAndBearing() {
        let brno = Geo.Point(lat: 49.1951, lon: 16.6068)
        XCTAssertEqual(Geo.distance(prague, brno), 185_000, accuracy: 2_000)
        XCTAssertEqual(Geo.bearing(prague, brno), 122, accuracy: 1)
        XCTAssertEqual(Geo.bearing(prague, Geo.Point(lat: 51, lon: 14.4213)), 0, accuracy: 0.001)
        XCTAssertEqual(Geo.bearing(prague, Geo.Point(lat: 50.0875, lon: 14.4)), 270, accuracy: 0.1)
        XCTAssertEqual(Geo.distance(prague, prague), 0)
    }

    func testTurningTakesTheShortWay() {
        XCTAssertEqual(Geo.turn(359, to: 1), 361)
        XCTAssertEqual(Geo.turn(1, to: 359), -1)
        XCTAssertEqual(Geo.turn(725, to: 10), 730)
        XCTAssertEqual(Geo.turn(-350, to: 20), -340)
    }

    func testTexts() {
        XCTAssertEqual([0, 22, 23, 180, 337, 338, 359.9].map(Geo.eighth), [0, 0, 1, 4, 7, 0, 0])
        XCTAssertEqual([3, 97.6, 104, 994, 996, 1_260].map(Geo.rough(distance:)), ["5 m", "100 m", "100 m", "990 m", "996 m", "1.3 km"])
        XCTAssertEqual(Geo.text(distance: 12.4), "12 m")
        XCTAssertEqual(Geo.text(distance: 1_234), "1.2 km")
        XCTAssertEqual(Geo.text(distance: 23_456), "23 km")
        XCTAssertEqual(Geo.text(Geo.Point(lat: 50.085383, lon: -14.424267)), "N 50° 05.123' W 014° 25.456'")
        XCTAssertEqual(Geo.text(Geo.Point(lat: 49.99999999, lon: 0)), "N 50° 00.000' E 000° 00.000'")
    }
}
