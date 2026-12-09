import Foundation
import Testing

@testable import GildongmuKit

/// 나들이 아파트 단지(spec 2026-12-09-e82-apartment-landmark-design.md §3). 단지와 길은 손으로 만든 합성 자료다.
@Suite("나들이 아파트 단지")
struct OutingApartmentTests {
    private let originLat = 36.0
    private let originLng = 128.0
    private let north = OutingHeading.valid(bearing: 0, uncertaintyDeg: 10)

    private func point(east: Double, north n: Double) -> RoutePoint {
        RoutePoint(lat: originLat + n / 111_320, lng: originLng + east / (111_320 * cos(originLat * .pi / 180)))
    }

    private func relations(_ apt: OutingApartment, at n: Double, heading: OutingHeading? = nil) -> [OutingRelation] {
        let p = point(east: 0, north: n)
        return outingApartmentPointRelations(apt, fixLat: p.lat, fixLng: p.lng, accuracy: 5, heading: heading ?? north)
    }

    /// 북쪽으로 곧게 걷는다(2m 간격). 단지마다 처음 지나친 위치(북쪽 m)를 돌려준다.
    private func walk(_ apts: [OutingApartment], from: Double = 0, to: Double = 300) -> [String: Double] {
        var state = OutingApartmentPassState()
        var held: Set<String> = []
        var firstPassed: [String: Double] = [:]
        var n = from
        while n <= to {
            let current = Dictionary(uniqueKeysWithValues: apts.map { ($0.id, relations($0, at: n)) })
            let step = outingApartmentPassStep(state, current: current, stopped: false, held: held)
            state = step.state
            for id in step.passed {
                #expect(firstPassed[id] == nil, "\(id)를 두 번 지나쳤다")
                firstPassed[id] = n
                held.insert(id)
            }
            n += 2
        }
        return firstPassed
    }

    @Test("동별 점: 길가에 가장 가까운 첫 동을 지날 때 한 번")
    func firstDongOnce() {
        let apt = OutingApartment(
            id: "apt-1",
            points: [point(east: 30, north: 40), point(east: 70, north: 90), point(east: 35, north: 140), point(east: 90, north: 200)],
            large: true)
        let passed = walk([apt])
        let at = try! #require(passed["apt-1"])
        // 첫 동(북쪽 40m)이 앞 구역(종방향 10m 밖)을 벗어나는 자리 — 단지 끝(200m)이 아니다.
        #expect(at >= 30 && at <= 34)
    }

    @Test("점 하나(단지 대표 점): 그 점을 지날 때, 옆 거리 상한 밖이면 말하지 않는다")
    func singlePoint() {
        let near = OutingApartment(id: "apt-near", points: [point(east: 50, north: 100)], large: nil)
        let far = OutingApartment(id: "apt-far", points: [point(east: 80, north: 100)], large: nil)
        let passed = walk([near, far])
        #expect((passed["apt-near"] ?? 0) >= 90 && (passed["apt-near"] ?? 0) <= 94)
        #expect(passed["apt-far"] == nil)
    }

    @Test("정지 fix는 다가옴을 세지 않는다")
    func stoppedCountsNothing() {
        let apt = OutingApartment(id: "apt-1", points: [point(east: 20, north: 0)], large: true)
        var state = OutingApartmentPassState()
        for d in [0.0, -5, 0, -20, 0, -30] {
            let rels = relations(apt, at: d, heading: OutingHeading.none)
            let step = outingApartmentPassStep(state, current: ["apt-1": rels], stopped: true, held: [])
            state = step.state
            #expect(step.passed.isEmpty)
        }
    }

    @Test("방향 없는 다가옴: 길가 거리 안으로 왔다가 멀어지면 지나침")
    func approachWithoutHeading() {
        let apt = OutingApartment(id: "apt-1", points: [point(east: 35, north: 50)], large: true)
        var state = OutingApartmentPassState()
        var passedAt: Double?
        var n = 0.0
        while n <= 120 {
            let step = outingApartmentPassStep(
                state, current: ["apt-1": relations(apt, at: n, heading: OutingHeading.none)], stopped: false, held: [])
            state = step.state
            if !step.passed.isEmpty, passedAt == nil { passedAt = n }
            n += 2
        }
        #expect(passedAt != nil)
    }

    @Test("점 수가 바뀐 재조회는 진행 방향 판정을 하지 않는다")
    func pointCountChange() {
        let a = OutingApartment(id: "apt-1", points: [point(east: 30, north: 20)], large: true)
        let b = OutingApartment(id: "apt-1", points: [point(east: 30, north: 20), point(east: 40, north: 60)], large: true)
        var state = OutingApartmentPassState()
        state = outingApartmentPassStep(state, current: ["apt-1": relations(a, at: 0)], stopped: false, held: []).state
        // 앞 → 옆 전이가 일어나는 자리지만 점 목록이 달라졌다.
        let step = outingApartmentPassStep(state, current: ["apt-1": relations(b, at: 22)], stopped: false, held: [])
        #expect(step.passed.isEmpty)
    }

    @Test("이미 묶음에 있거나 말한 단지는 다시 지나치지 않는다")
    func heldIsSkipped() {
        let apt = OutingApartment(id: "apt-1", points: [point(east: 30, north: 20)], large: true)
        var state = OutingApartmentPassState()
        state = outingApartmentPassStep(state, current: ["apt-1": relations(apt, at: 0)], stopped: false, held: ["apt-1"]).state
        let step = outingApartmentPassStep(state, current: ["apt-1": relations(apt, at: 22)], stopped: false, held: ["apt-1"])
        #expect(step.passed.isEmpty)
    }

    @Test("좌우: 한쪽이면 그쪽, 가까운 부분이 양쪽이면 모름, 가장 가까운 점이 모름이면 모름")
    func sideMerge() {
        let right = OutingApartment(id: "r", points: [point(east: 30, north: 5), point(east: 60, north: 30)], large: true)
        #expect(outingApartmentRelation(relations(right, at: 0))?.side == .right)
        let both = OutingApartment(id: "b", points: [point(east: 30, north: 5), point(east: -40, north: 10)], large: true)
        #expect(outingApartmentRelation(relations(both, at: 0))?.side == .unknown)
        // 왼쪽 점이 가까운 부분 밖(옆 60m 밖)이면 섞이지 않는다.
        let farLeft = OutingApartment(id: "f", points: [point(east: 30, north: 5), point(east: -90, north: 10)], large: true)
        #expect(outingApartmentRelation(relations(farLeft, at: 0))?.side == .right)
        // 가장 가까운 점이 진행선 위(좌우 여유 안)이면 모름.
        let onLine = OutingApartment(id: "o", points: [point(east: 1, north: 20), point(east: 40, north: 30)], large: true)
        #expect(outingApartmentRelation(relations(onLine, at: 0))?.side == .unknown)
        #expect(outingApartmentRelation([]) == nil)
    }

    @Test("단지 관계의 거리는 가장 가까운 점까지")
    func nearestDistance() {
        let apt = OutingApartment(id: "a", points: [point(east: 100, north: 0), point(east: 30, north: 0)], large: true)
        let r = try! #require(outingApartmentRelation(relations(apt, at: 0)))
        #expect(abs(r.d - 30) < 0.5)
    }

    @Test("등급: 큰 단지만 이정표, 모름은 가게")
    func tier() {
        #expect(outingApartmentTier(large: true) == .landmark)
        #expect(outingApartmentTier(large: false) == .shop)
        #expect(outingApartmentTier(large: nil) == .shop)
    }

    @Test("윗줄: 단지의 점마다 후보로 넣으면 먼저 닿는 점까지 거리")
    func nextLandmarkPerPoint() {
        let apt = OutingApartment(id: "a", points: [point(east: 10, north: 120), point(east: 15, north: 60)], large: true)
        let entries = relations(apt, at: 0).map { (id: apt.id, tier: outingApartmentTier(large: apt.large), relation: $0) }
        let next = try! #require(outingNextLandmark(entries))
        #expect(next.id == "a")
        #expect(next.meters == outingQuantizedMeters(relations(apt, at: 0)[1].d))
    }

    @Test("앞 상황: 아랫줄에는 단지가 한 번만, 윗줄은 먼저 닿는 점")
    func aheadPickOnce() {
        let apt = OutingApartment(
            id: "a", points: [point(east: 8, north: 12), point(east: 12, north: 20), point(east: 10, north: 90)], large: true)
        let rels = relations(apt, at: 0)
        let ahead = OutingApartmentAhead(
            id: "a", tier: .landmark, points: rels, relation: try! #require(outingApartmentRelation(rels)))
        let pick = try! #require(
            outingAheadPick(heading: north, places: [], apartments: [ahead], crosswalks: [], junctions: []))
        #expect(pick.near == [.place(id: "a", side: .right)])
        #expect(pick.next?.id == "a")
        #expect(outingAheadPick(heading: .none, places: [], apartments: [ahead], crosswalks: [], junctions: []) == nil)
    }

    @Test("3-state: 아파트 원천 실패는 「이정표 없음」을 막고, 모르는 앱은 그대로")
    func listStatus() {
        #expect(outingLandmarkListStatus(places: .ready, apartments: .ok) == .ready)
        #expect(outingLandmarkListStatus(places: .ready, apartments: .absent) == .ready)
        #expect(outingLandmarkListStatus(places: .ready, apartments: .error) == .failed)
        #expect(outingLandmarkListStatus(places: .loading, apartments: .ok) == .loading)
        #expect(outingLandmarkListStatus(places: .outOfCoverage, apartments: .error) == .outOfCoverage)
    }

    @Test("묶음: 아파트는 지나옴 거리를 따로 받는다")
    func bundleStaleOverride() {
        var bundle = OutingBundle()
        #expect(bundle.enqueue(["apt-1", "apt-2"], staleMeters: outingApartmentStaleMeters) == ["apt-1", "apt-2"])
        #expect(bundle.enqueue(["apt-1"], staleMeters: outingApartmentStaleMeters).isEmpty)
        let p70 = point(east: 70, north: 0)
        let p90 = point(east: 90, north: 0)
        let o = point(east: 0, north: 0)
        let r70 = outingProject(fixLat: o.lat, fixLng: o.lng, accuracy: 5, heading: north, placeLat: p70.lat, placeLng: p70.lng)
        let r90 = outingProject(fixLat: o.lat, fixLng: o.lng, accuracy: 5, heading: north, placeLat: p90.lat, placeLng: p90.lng)
        let out = bundle.compose(relations: ["apt-1": r70, "apt-2": r90])
        #expect(out.line?.ids == ["apt-1"])
        #expect(out.passedBy == ["apt-2"])
    }

    @Test("응답: 상태 ok·없음·실패, 점·큰 단지 해석")
    func decode() throws {
        func decode(_ json: String) throws -> OutingAroundResult {
            try JSONDecoder().decode(OutingAroundResult.self, from: Data(json.utf8))
        }
        let place = #"{"id":"apt-1","name":"서울아파트","category":"apartment","categoryRaw":"부동산 > 주거시설 > 아파트","distanceMeters":120,"bearing":"n","lat":37.5,"lng":127.0,"phone":null,"link":null"#
        let ok = try decode(#"{"places":[],"apartments":["# + place + #","points":[[37.5,127.0],[37.501,127.001]],"large":true}],"apartmentsStatus":"ok"}"#)
        #expect(ok.apartmentsStatus == .ok)
        #expect(ok.apartments.first?.points.count == 2)
        #expect(ok.apartments.first?.apartment.large == true)
        let unknownSize = try decode(#"{"places":[],"apartments":["# + place + #","points":[[37.5,127.0]],"large":null}],"apartmentsStatus":"ok"}"#)
        #expect(unknownSize.apartments.first?.large == nil)
        #expect(try decode(#"{"places":[]}"#).apartmentsStatus == .absent)
        let failed = try decode(#"{"places":[],"apartmentsStatus":"error"}"#)
        #expect(failed.apartmentsStatus == .error)
        #expect(failed.apartments.isEmpty)
    }
}
