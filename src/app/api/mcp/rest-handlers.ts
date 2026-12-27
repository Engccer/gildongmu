import type { NextRequest } from "next/server";
import { GET as addressSearch } from "@/app/api/address/search/route";
import { GET as airQualityNearby } from "@/app/api/air-quality/nearby/route";
import { GET as bikeNearby } from "@/app/api/bike/nearby/route";
import { GET as busNearby } from "@/app/api/bus/nearby/route";
import { GET as busRoute } from "@/app/api/bus/route/route";
import { GET as clinicNearby } from "@/app/api/clinic/nearby/route";
import { GET as congestionNearby } from "@/app/api/congestion/nearby/route";
import { GET as eventsNearby } from "@/app/api/events/nearby/route";
import { GET as geocode } from "@/app/api/geocode/route";
import { GET as nearbyOverview } from "@/app/api/nearby/overview/route";
import { GET as places } from "@/app/api/places/route";
import { GET as placesAround } from "@/app/api/places/around/route";
import { GET as placesBarrierFree } from "@/app/api/places/barrier-free/route";
import { GET as placesBarrierFreeDetail } from "@/app/api/places/barrier-free/detail/route";
import { GET as placesKids } from "@/app/api/places/kids/route";
import { GET as routeCar } from "@/app/api/route/car/route";
import { GET as routeTransit } from "@/app/api/route/transit/route";
import { GET as routeWalk } from "@/app/api/route/walk/route";
import { GET as stationFacilities } from "@/app/api/station/facilities/route";
import { GET as stationMeta } from "@/app/api/station/meta/route";
import { GET as stationMetroFacilities } from "@/app/api/station/metro-facilities/route";
import { GET as stationSubwayArrival } from "@/app/api/station/subway-arrival/route";
import { GET as stationSubwayArrivalNearby } from "@/app/api/station/subway-arrival/nearby/route";
import { GET as stationTimetable } from "@/app/api/station/timetable/route";
import { GET as walkNearby } from "@/app/api/walk/nearby/route";
import { GET as weatherNearby } from "@/app/api/weather/nearby/route";
import { GET as whereAmI } from "@/app/api/where-am-i/route";

/**
 * 원격 MCP 도구가 부르는 REST 처리 함수(카탈로그 `path` → 라우트의 `GET`). HTTP로 자기 주소를 다시 부르지 않고
 * 함수를 직접 부른다. 카탈로그에 `mcp: true` 항목을 더하면 여기에도 더한다(`route.test.ts`가 강제).
 */
export const REST_HANDLERS: Record<string, (request: NextRequest) => Promise<Response>> = {
  "/api/address/search": addressSearch,
  "/api/air-quality/nearby": airQualityNearby,
  "/api/bike/nearby": bikeNearby,
  "/api/bus/nearby": busNearby,
  "/api/bus/route": busRoute,
  "/api/clinic/nearby": clinicNearby,
  "/api/congestion/nearby": congestionNearby,
  "/api/events/nearby": eventsNearby,
  "/api/geocode": geocode,
  "/api/nearby/overview": nearbyOverview,
  "/api/places": places,
  "/api/places/around": placesAround,
  "/api/places/barrier-free": placesBarrierFree,
  "/api/places/barrier-free/detail": placesBarrierFreeDetail,
  "/api/places/kids": placesKids,
  "/api/route/car": routeCar,
  "/api/route/transit": routeTransit,
  "/api/route/walk": routeWalk,
  "/api/station/facilities": stationFacilities,
  "/api/station/meta": stationMeta,
  "/api/station/metro-facilities": stationMetroFacilities,
  "/api/station/subway-arrival": stationSubwayArrival,
  "/api/station/subway-arrival/nearby": stationSubwayArrivalNearby,
  "/api/station/timetable": stationTimetable,
  "/api/walk/nearby": walkNearby,
  "/api/weather/nearby": weatherNearby,
  "/api/where-am-i": whereAmI,
};
