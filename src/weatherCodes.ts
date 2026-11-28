export type WeatherKind = "clear" | "partly-cloudy" | "cloud" | "fog" | "rain" | "snow" | "storm";

export function weatherCondition(code: number): { label: string; kind: WeatherKind } {
  switch (code) {
    case 0: return { label: "Clear", kind: "clear" };
    case 1: return { label: "Mainly clear", kind: "partly-cloudy" };
    case 2: return { label: "Partly cloudy", kind: "partly-cloudy" };
    case 3: return { label: "Overcast", kind: "cloud" };
    case 45: return { label: "Fog", kind: "fog" };
    case 48: return { label: "Rime fog", kind: "fog" };
    case 51: case 53: case 55: return { label: "Drizzle", kind: "rain" };
    case 56: case 57: return { label: "Freezing drizzle", kind: "rain" };
    case 61: case 63: case 65: return { label: "Rain", kind: "rain" };
    case 66: case 67: return { label: "Freezing rain", kind: "rain" };
    case 71: case 73: case 75: return { label: "Snow", kind: "snow" };
    case 77: return { label: "Snow grains", kind: "snow" };
    case 80: case 81: case 82: return { label: "Rain showers", kind: "rain" };
    case 85: case 86: return { label: "Snow showers", kind: "snow" };
    case 95: case 97: return { label: "Thunderstorm", kind: "storm" };
    case 96: case 99: return { label: "Thunderstorm with hail", kind: "storm" };
    default: return { label: "Weather unavailable", kind: "cloud" };
  }
}
