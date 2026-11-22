// Print the on-screen windows whose owner name matches the first argument: id, owner, title, bounds. For screencapture -l<id>.
import CoreGraphics
import Foundation
let match = CommandLine.arguments.count > 1 ? CommandLine.arguments[1].lowercased() : ""
let list = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
for w in list {
  let owner = (w[kCGWindowOwnerName as String] as? String) ?? ""
  let pid = (w[kCGWindowOwnerPID as String] as? Int) ?? 0
  if !owner.lowercased().contains(match) && String(pid) != match { continue }
  let id = w[kCGWindowNumber as String] as? Int ?? 0
  let name = (w[kCGWindowName as String] as? String) ?? ""
  let layer = w[kCGWindowLayer as String] as? Int ?? 0
  let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
  print(id, pid, owner, "|", name, "| layer", layer, b["Width"] ?? "", "x", b["Height"] ?? "")
}
