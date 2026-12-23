import AVFoundation

/// The radar sound while the app is on screen. Played natively because sound
/// from the web view follows silent mode, and would stay quiet there.
/// Same four tones as `radarBeep` in web/static/app.js.
@MainActor
final class Chime: NSObject, AVAudioPlayerDelegate {
    static let shared = Chime()
    private var player: AVAudioPlayer?

    /// Returns whether iOS started playing.
    func play() throws -> Bool {
        if player == nil {
            player = try AVAudioPlayer(data: Self.wav)
            player?.delegate = self
        }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, options: .duckOthers)     // audible in silent mode; music only gets quieter
        try session.setActive(true)
        player?.currentTime = 0
        return player?.play() ?? false
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        // Gives music its volume back.
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private static let wav: Data = {
        let rate = 44_100.0, gap = 0.18, length = 0.16
        let tones = [880.0, 1320, 880, 1320]
        var samples = [Int16](repeating: 0, count: Int((gap * 3 + 0.2) * rate))
        for (index, frequency) in tones.enumerated() {
            let start = Int(Double(index) * gap * rate)
            for n in 0..<Int(length * rate) {
                let t = Double(n) / rate
                // quick rise, then an exponential fade, so the tones do not click
                let level = 0.8 * min(t / 0.01, 1) * pow(0.002, max(0, t - 0.02) / (length - 0.02))
                samples[start + n] = Int16(sin(2 * .pi * frequency * t) * level * Double(Int16.max))
            }
        }
        var data = Data()
        func put<T: FixedWidthInteger>(_ value: T) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        let bytes = UInt32(samples.count * 2)
        data.append(contentsOf: "RIFF".utf8); put(36 + bytes); data.append(contentsOf: "WAVEfmt ".utf8)
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1))               // PCM, mono
        put(UInt32(rate)); put(UInt32(rate) * 2); put(UInt16(2)); put(UInt16(16))
        data.append(contentsOf: "data".utf8); put(bytes)
        samples.forEach { put($0) }
        return data
    }()
}
