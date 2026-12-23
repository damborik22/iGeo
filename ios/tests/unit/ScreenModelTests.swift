import XCTest
@testable import iGeo

final class ScreenModelTests: XCTestCase {
    func testScreenFromTheWebSide() throws {
        var screen = try Screen(json: ##"{"title":"Filtry","sections":[{"title":"A","rows":[{"id":"x","kind":"toggle","title":"X","value":"0","badge":{"text":"T","color":"#3d9948"}},{"id":"d","kind":"slider","title":"D","value":"4.5","min":1,"max":5,"step":0.5}]}],"menu":[]}"##)
        screen.set("x", "1")
        XCTAssertEqual(screen.sections[0].rows.map(\.value), ["1", "4.5"])
        XCTAssertFalse(screen.isEmpty)
        XCTAssertTrue(try Screen(json: #"{"title":"","sections":[{"rows":[]}],"empty":"Nic"}"#).isEmpty)
        XCTAssertThrowsError(try Screen(json: #"{"title":"","sections":[{"rows":[{"id":"x","kind":"new","title":""}]}]}"#))
        XCTAssertEqual(rgb("#ff0080").0, 1)
        XCTAssertEqual(rgb("#ff0080").2, 128.0 / 255)
    }
}
