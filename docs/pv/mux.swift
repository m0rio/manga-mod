// 動画に音を付ける（映像は作り直さない）。使い方: swift mux.swift <映像.mp4> <音.m4a> <出力.mp4>
import AVFoundation
let a = CommandLine.arguments.map { URL(fileURLWithPath: $0) }
let v = AVURLAsset(url: a[1]), s = AVURLAsset(url: a[2]), mix = AVMutableComposition()
let range = CMTimeRange(start: .zero, duration: v.duration)
try mix.addMutableTrack(withMediaType: .video, preferredTrackID: 0)!.insertTimeRange(range, of: v.tracks(withMediaType: .video)[0], at: .zero)
try mix.addMutableTrack(withMediaType: .audio, preferredTrackID: 0)!.insertTimeRange(CMTimeRange(start: .zero, duration: min(v.duration, s.duration)), of: s.tracks(withMediaType: .audio)[0], at: .zero)
try? FileManager.default.removeItem(at: a[3])
let e = AVAssetExportSession(asset: mix, presetName: AVAssetExportPresetPassthrough)!
e.outputURL = a[3]; e.outputFileType = .mp4; e.shouldOptimizeForNetworkUse = true
let sem = DispatchSemaphore(value: 0); e.exportAsynchronously { sem.signal() }; sem.wait()
let r = AVURLAsset(url: a[3]); print(e.status == .completed ? "ok" : "\(String(describing: e.error))", r.tracks.map { "\($0.mediaType.rawValue) \(CMTimeGetSeconds($0.timeRange.duration))" })
