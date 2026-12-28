import Foundation
import Observation

/// `/api/address/english` 한 요청의 상한(웹 `english-address-limits.ts` 미러).
private let maxCount = 10
private let maxLength = 100

private struct EnglishAddressesResponse: Decodable, Sendable {
    let englishAddresses: [String?]
}

/// 한국어 주소(1~10개) → 영문 주소. 보낸 순서 그대로이고 영문이 없거나 실패한 줄은 nil이다.
public func fetchEnglishAddresses(client: APIClient, of addresses: [String]) async throws -> [String?] {
    let response: EnglishAddressesResponse = try await client.get(
        "/api/address/english", query: addresses.map { URLQueryItem(name: "address", value: $0) })
    return response.englishAddresses
}

/// 목록에 보이는 줄의 영문 주소(웹 `useEnglishAddresses` 미러, 무장애 관광지·아이 놀 곳).
/// 비-ko 화면만 묻고, 한 결과 안에서 이미 물은 주소는 실패했더라도 다시 묻지 않는다. 통지하지 않는다.
///
/// `load`는 화면의 `.task`가 아니라 모델의 `Task`에서 부른다. 상세로 넘어가며 취소되면 물은 것으로 남은 채 답을 잃는다.
@Observable @MainActor
public final class EnglishAddressBook {
    private var received: [String: String] = [:]
    @ObservationIgnored private var asked: Set<String> = []
    /// 결과 번호. 늦게 온 옛 답을 가른다.
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private let lookup: @MainActor ([String]) async throws -> [String?]

    public init(lookup: @escaping @MainActor ([String]) async throws -> [String?]) { self.lookup = lookup }

    public convenience init(client: APIClient) {
        self.init { try await fetchEnglishAddresses(client: client, of: $0) }
    }

    /// 없으면 nil(호출부가 한국어 주소를 그대로 보인다).
    public func english(for korean: String) -> String? { received[korean] }

    /// 새 목록이 설 때(`NearbyLoadCore.willCommit`) 부른다.
    public func reset() {
        generation += 1
        received = [:]
        asked = []
    }

    /// `visible`은 지금 보이는 줄의 주소 전부다. 아직 묻지 않은 것만 묻는다.
    public func load(visible: [String], lang: String) async {
        guard lang != "ko" else { return }
        let current = generation
        var fresh: [String] = []
        for address in visible
        where !address.trimmingCharacters(in: .whitespaces).isEmpty && address.count <= maxLength
            && asked.insert(address).inserted {
            fresh.append(address)
        }
        for start in stride(from: 0, to: fresh.count, by: maxCount) {
            let batch = Array(fresh[start..<min(start + maxCount, fresh.count)])
            let english = (try? await lookup(batch)) ?? []
            guard generation == current else { return }
            for (korean, value) in zip(batch, english) {
                if let value { received[korean] = value }
            }
        }
    }
}
