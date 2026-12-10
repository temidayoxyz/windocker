use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::str::FromStr;

use chrono::{DateTime, Offset, TimeZone, Timelike, Utc};

use crate::model::{
    AiProviderStat, CalEvent, CurrencyNow, DayPoint, GithubNow, HourPoint, WeatherNow,
};

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(8))
        .build()
}

const RESPONSE_LIMIT: u64 = 1024 * 1024;

fn api_json<T: serde::de::DeserializeOwned>(
    response: Result<ureq::Response, ureq::Error>,
    provider: &str,
) -> Result<T, String> {
    let mut data = Vec::new();
    response
        .map_err(|error| service_error(provider, error))?
        .into_reader()
        .take(RESPONSE_LIMIT + 1)
        .read_to_end(&mut data)
        .map_err(|_| format!("{provider} response could not be read."))?;
    if data.len() as u64 > RESPONSE_LIMIT {
        return Err(format!("{provider} response is too large."));
    }
    serde_json::from_slice(&data).map_err(|_| format!("{provider} returned an invalid response."))
}

pub fn weather(query: &str) -> WeatherNow {
    if query.trim().is_empty() {
        return weather_error("", "Choose a city.");
    }
    let client = agent();
    let geo_url = format!(
        "https://geocoding-api.open-meteo.com/v1/search?name={}&count=1&language=en&format=json",
        url_encode(query.trim())
    );
    let geocoding: Geocoding = match api_json(client.get(&geo_url).call(), "Weather geocoding") {
        Ok(value) => value,
        Err(error) => return weather_error(query, &error),
    };
    let Some(place) = geocoding.results.into_iter().next() else {
        return weather_error(query, "No matching city.");
    };
    if !(-90.0..=90.0).contains(&place.latitude) || !(-180.0..=180.0).contains(&place.longitude) {
        return weather_error(query, "Weather geocoding returned invalid coordinates.");
    }
    let city = if place.name.trim().is_empty() {
        query.trim()
    } else {
        &place.name
    };
    let url = format!(
        concat!(
            "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&timezone=auto&timeformat=unixtime&forecast_days=4",
            "&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
            "&hourly=temperature_2m,weather_code",
            "&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset"
        ),
        place.latitude,
        place.longitude
    );
    match api_json(client.get(&url).call(), "Weather")
        .and_then(|body| forecast(city, body, Utc::now()))
    {
        Ok(weather) => weather,
        Err(error) => weather_error(city, &error),
    }
}

#[derive(serde::Deserialize)]
struct Geocoding {
    #[serde(default)]
    results: Vec<Place>,
}

#[derive(serde::Deserialize)]
struct Place {
    name: String,
    latitude: f64,
    longitude: f64,
}

#[derive(serde::Deserialize)]
struct Forecast {
    timezone: String,
    current: CurrentWeather,
    hourly: HourlyWeather,
    daily: DailyWeather,
}

#[derive(serde::Deserialize)]
struct CurrentWeather {
    temperature_2m: f32,
    weather_code: i32,
    wind_speed_10m: f32,
    relative_humidity_2m: f32,
    precipitation: f32,
}

#[derive(serde::Deserialize)]
struct HourlyWeather {
    time: Vec<i64>,
    temperature_2m: Vec<Option<f32>>,
    weather_code: Vec<Option<i32>>,
}

#[derive(serde::Deserialize)]
struct DailyWeather {
    time: Vec<i64>,
    temperature_2m_max: Vec<Option<f32>>,
    temperature_2m_min: Vec<Option<f32>>,
    weather_code: Vec<Option<i32>>,
    sunrise: Vec<Option<i64>>,
    sunset: Vec<Option<i64>>,
}

fn forecast(city: &str, forecast: Forecast, now: DateTime<Utc>) -> Result<WeatherNow, String> {
    let zone: chrono_tz::Tz = forecast
        .timezone
        .parse()
        .map_err(|_| "Weather returned an unsupported time zone.")?;
    let local = |stamp| DateTime::from_timestamp(stamp, 0).map(|time| time.with_timezone(&zone));
    let current = forecast.current;
    if [
        current.temperature_2m,
        current.wind_speed_10m,
        current.relative_humidity_2m,
        current.precipitation,
    ]
    .iter()
    .any(|value| !value.is_finite())
    {
        return Err("Weather returned an invalid current observation.".into());
    }

    let hourly = forecast
        .hourly
        .time
        .into_iter()
        .zip(forecast.hourly.temperature_2m)
        .zip(forecast.hourly.weather_code)
        .filter_map(|((time, temp), code)| {
            let stamp = local(time)?;
            (time.saturating_add(3600) > now.timestamp()).then_some(HourPoint {
                label: stamp.format("%H:%M").to_string(),
                temp_c: temp.filter(|value| value.is_finite())?,
                code: code?,
            })
        })
        .take(6)
        .collect();

    let daily_weather = forecast.daily;
    // Keep each row aligned with its own date: filtering here used to drop a
    // today row with a null field and silently promote tomorrow into "today",
    // pairing tomorrow's hi/lo with today's sunrise/sunset.
    let rows: Vec<_> = daily_weather
        .time
        .iter()
        .zip(daily_weather.temperature_2m_max.iter())
        .zip(daily_weather.temperature_2m_min.iter())
        .zip(daily_weather.weather_code.iter())
        .map(|(((time, hi), lo), code)| {
            Some(DayPoint {
                label: local(*time)?.format("%a").to_string(),
                hi: (*hi).filter(|value| value.is_finite())?,
                lo: (*lo).filter(|value| value.is_finite())?,
                code: (*code)?,
            })
        })
        .collect();
    let (today_hi, today_lo) = rows
        .first()
        .and_then(|row| row.as_ref())
        .map(|today| (today.hi, today.lo))
        .ok_or("Weather did not return a valid daily forecast.")?;
    let daily: Vec<_> = rows.into_iter().flatten().collect();
    let solar_time = |values: &[Option<i64>]| {
        values
            .first()
            .copied()
            .flatten()
            .and_then(local)
            .map(|time| time.format("%H:%M").to_string())
            .unwrap_or_default()
    };

    Ok(WeatherNow {
        city: city.into(),
        temp_c: current.temperature_2m,
        code: current.weather_code,
        wind: current.wind_speed_10m,
        humidity: current.relative_humidity_2m,
        precip: current.precipitation,
        hi: today_hi,
        lo: today_lo,
        sunrise: solar_time(&daily_weather.sunrise),
        sunset: solar_time(&daily_weather.sunset),
        hourly,
        daily,
        error: None,
    })
}

fn weather_error(city: &str, message: &str) -> WeatherNow {
    WeatherNow {
        city: city.to_string(),
        temp_c: 0.0,
        code: -1,
        wind: 0.0,
        humidity: 0.0,
        precip: 0.0,
        hi: 0.0,
        lo: 0.0,
        sunrise: String::new(),
        sunset: String::new(),
        hourly: Vec::new(),
        daily: Vec::new(),
        error: Some(message.to_string()),
    }
}

pub fn currency(from: &str, to: &str, amount: f64) -> CurrencyNow {
    let from = from.trim().to_ascii_uppercase();
    let to = to.trim().to_ascii_uppercase();
    let result = currency_rate(&from, &to);
    CurrencyNow {
        from,
        to,
        rate: result.as_ref().copied().unwrap_or_default(),
        amount,
        error: result.err(),
    }
}

fn currency_rate(from: &str, to: &str) -> Result<f64, String> {
    let is_code =
        |code: &str| code.len() == 3 && code.bytes().all(|byte| byte.is_ascii_uppercase());
    if !is_code(from) || !is_code(to) {
        return Err("Enter two three-letter currency codes, such as USD and EUR.".into());
    }
    if from == to {
        return Ok(1.0);
    }
    #[derive(serde::Deserialize)]
    struct Quote {
        base: String,
        quote: String,
        rate: f64,
    }
    let url = format!("https://api.frankfurter.dev/v2/providers/ecb/rate/{from}/{to}");
    let quote: Quote = api_json(agent().get(&url).call(), "Frankfurter")?;
    if quote.base != from || quote.quote != to || !quote.rate.is_finite() || quote.rate <= 0.0 {
        return Err("Frankfurter returned an invalid quote for that currency pair.".into());
    }
    Ok(quote.rate)
}

pub fn github(token: &str) -> GithubNow {
    let token = token.trim();
    if token.is_empty() {
        return github_error("Add a GitHub token.");
    }
    let query = r#"query { viewer { login contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { contributionCount date } } } } } }"#;
    let response = agent()
        .post("https://api.github.com/graphql")
        .set("Authorization", &format!("Bearer {token}"))
        .set("User-Agent", "Windocker")
        .send_json(serde_json::json!({ "query": query }));
    match api_json(response, "GitHub")
        .and_then(|body| github_calendar(&body, chrono::Local::now().date_naive()))
    {
        Ok(stats) => stats,
        Err(error) => github_error(&error),
    }
}

fn github_error(message: &str) -> GithubNow {
    GithubNow {
        login: String::new(),
        total: 0,
        streak: 0,
        cells: Vec::new(),
        error: Some(message.to_string()),
    }
}

fn github_calendar(
    body: &serde_json::Value,
    today: chrono::NaiveDate,
) -> Result<GithubNow, String> {
    if body["errors"]
        .as_array()
        .is_some_and(|errors| !errors.is_empty())
    {
        return Err("GitHub could not access the contribution calendar. Check the token and its permissions.".into());
    }
    let invalid = || "GitHub returned an incomplete contribution calendar.".to_string();
    let viewer = &body["data"]["viewer"];
    let calendar = &viewer["contributionsCollection"]["contributionCalendar"];
    let login = viewer["login"]
        .as_str()
        .filter(|name| !name.is_empty())
        .ok_or_else(invalid)?;
    let total = calendar["totalContributions"]
        .as_i64()
        .filter(|total| *total >= 0)
        .ok_or_else(invalid)?;
    let mut days = std::collections::BTreeMap::new();
    for week in calendar["weeks"].as_array().ok_or_else(invalid)? {
        for day in week["contributionDays"].as_array().ok_or_else(invalid)? {
            let date = day["date"]
                .as_str()
                .and_then(|text| chrono::NaiveDate::parse_from_str(text, "%Y-%m-%d").ok())
                .ok_or_else(invalid)?;
            let count = day["contributionCount"]
                .as_u64()
                .and_then(|count| i32::try_from(count).ok())
                .ok_or_else(invalid)?;
            days.insert(date, count);
        }
    }
    if days.is_empty() {
        return Err(invalid());
    }
    let mut day = today;
    if days.get(&day).copied().unwrap_or(0) == 0 {
        day = day.pred_opt().ok_or_else(invalid)?;
    }
    let mut streak = 0;
    while days.get(&day).is_some_and(|count| *count > 0) {
        streak += 1;
        let Some(previous) = day.pred_opt() else {
            break;
        };
        day = previous;
    }
    Ok(GithubNow {
        login: login.to_owned(),
        total,
        streak,
        cells: days.into_values().collect(),
        error: None,
    })
}

pub fn ai_usage_stats(deepseek_key: &str) -> Vec<AiProviderStat> {
    let mut stats = Vec::new();
    if let Some(home) = std::env::var_os("USERPROFILE")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
    {
        let now = chrono::Local::now().date_naive();
        let claude = home.join(".claude").join("stats-cache.json");
        stats.push(match read_claude_stats(&claude, now) {
            Ok((today, week, model)) => activity_stat(
                "claude",
                "Claude",
                ("Today", &format!("{today} msgs")),
                ("7d", &format!("{week} msgs")),
                &model,
                "Messages recorded in the local Claude Code activity cache.",
            ),
            Err(error) => unavailable_stat("claude", "Claude", "Claude Code", error),
        });

        let gemini_root = home.join(".gemini");
        if gemini_root.is_dir() {
            stats.push(local_session_stat(
                &gemini_root,
                SessionProvider::Gemini,
                std::time::SystemTime::now(),
            ));
        }
        let codex_root = std::env::var_os("CODEX_HOME")
            .filter(|value| !value.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".codex"));
        if codex_root.is_dir() {
            stats.push(local_session_stat(
                &codex_root,
                SessionProvider::Codex,
                std::time::SystemTime::now(),
            ));
        }
    }

    let key = deepseek_key.trim();
    if !key.is_empty() {
        let response = agent()
            .get("https://api.deepseek.com/user/balance")
            .set("Authorization", &format!("Bearer {key}"))
            .call();
        let stat = api_json(response, "DeepSeek")
            .and_then(deepseek_stats)
            .unwrap_or_else(|error| {
                unavailable_stat("deepseek", "DeepSeek", "DeepSeek API", &error)
            });
        stats.push(stat);
    }
    stats
}

fn activity_stat(
    id: &str,
    name: &str,
    first: (&str, &str),
    second: (&str, &str),
    model: &str,
    detail: &str,
) -> AiProviderStat {
    AiProviderStat {
        id: id.to_owned(),
        name: name.to_owned(),
        primary_label: first.0.to_owned(),
        primary_meta: first.1.to_owned(),
        secondary_label: second.0.to_owned(),
        secondary_meta: second.1.to_owned(),
        model: model.to_owned(),
        detail: detail.to_owned(),
        connected: true,
    }
}

fn unavailable_stat(id: &str, name: &str, model: &str, error: &str) -> AiProviderStat {
    let mut stat = activity_stat(id, name, ("Status", "Unavailable"), ("", ""), model, error);
    stat.connected = false;
    stat
}

#[derive(serde::Deserialize)]
struct BalanceResponse {
    is_available: bool,
    balance_infos: Vec<Balance>,
}

#[derive(serde::Deserialize)]
struct Balance {
    currency: String,
    total_balance: String,
}

fn deepseek_stats(body: BalanceResponse) -> Result<AiProviderStat, String> {
    if body.balance_infos.is_empty()
        || body.balance_infos.iter().any(|balance| {
            balance.currency.len() != 3
                || !balance
                    .currency
                    .bytes()
                    .all(|byte| byte.is_ascii_uppercase())
                || balance
                    .total_balance
                    .parse::<f64>()
                    .map_or(true, |amount| !amount.is_finite())
        })
    {
        return Err("DeepSeek returned an invalid balance.".into());
    }
    let balances: Vec<_> = body
        .balance_infos
        .iter()
        .map(|balance| format!("{} {}", balance.total_balance, balance.currency))
        .collect();
    Ok(activity_stat(
        "deepseek",
        "DeepSeek",
        ("Balance", &balances.join(" · ")),
        (
            "Status",
            if body.is_available {
                "Active"
            } else {
                "Insufficient"
            },
        ),
        "DeepSeek API",
        "Live balance reported by DeepSeek.",
    ))
}

fn read_claude_stats(
    path: &Path,
    today: chrono::NaiveDate,
) -> Result<(u64, u64, String), &'static str> {
    let file = std::fs::File::open(path)
        .map_err(|_| "Claude Code’s local activity cache is unavailable.")?;
    let mut data = Vec::new();
    file.take(RESPONSE_LIMIT + 1)
        .read_to_end(&mut data)
        .map_err(|_| "Claude Code’s local activity cache could not be read.")?;
    if data.len() as u64 > RESPONSE_LIMIT {
        return Err("Claude Code’s local activity cache is too large.");
    }
    let value = serde_json::from_slice(&data)
        .map_err(|_| "Claude Code’s local activity cache is invalid.")?;
    claude_stats(&value, today)
}

fn claude_stats(
    value: &serde_json::Value,
    today: chrono::NaiveDate,
) -> Result<(u64, u64, String), &'static str> {
    let daily = value["dailyActivity"]
        .as_array()
        .ok_or("Claude Code’s local activity cache has no daily activity records.")?;
    let first_day = today - chrono::Duration::days(6);
    let mut counts = HashMap::new();
    for record in daily {
        let Some(date) = record["date"]
            .as_str()
            .and_then(|date| chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").ok())
        else {
            continue;
        };
        if (first_day..=today).contains(&date) {
            let count = record["messageCount"].as_u64().unwrap_or_default();
            counts.insert(date, count);
        }
    }
    let today_count = counts.get(&today).copied().unwrap_or_default();
    let week = counts.into_values().fold(0_u64, u64::saturating_add);
    let dominant = value["modelUsage"]
        .as_object()
        .and_then(|models| {
            models
                .iter()
                .max_by_key(|(_, model)| {
                    let output = model["outputTokens"].as_u64().unwrap_or_default();
                    let input = model["inputTokens"].as_u64().unwrap_or_default();
                    input.saturating_add(output)
                })
                .map(|(name, _)| name.as_str())
        })
        .unwrap_or("Claude");
    let model = dominant.strip_prefix("claude-").unwrap_or(dominant);
    let model = model
        .split("-20")
        .next()
        .unwrap_or(model)
        .chars()
        .take(64)
        .collect();
    Ok((today_count, week, model))
}

#[derive(Clone, Copy)]
enum SessionProvider {
    Gemini,
    Codex,
}

impl SessionProvider {
    fn session_id(self, path: &Path) -> Option<&str> {
        let file = path.file_name()?.to_str()?;
        match self {
            Self::Gemini if path.parent()?.file_name()? == "chats" => file
                .strip_suffix(".jsonl")
                .or_else(|| file.strip_suffix(".json"))?
                .strip_prefix("session-"),
            Self::Codex => {
                let stem = file
                    .strip_suffix(".jsonl.zst")
                    .or_else(|| file.strip_suffix(".jsonl"))?;
                let id = stem.strip_prefix("rollout-")?.get(20..)?;
                let id = id.split_once('_').map_or(id, |(thread, _)| thread);
                (!id.is_empty()).then_some(id)
            }
            _ => None,
        }
    }
}

fn local_session_stat(
    root: &Path,
    provider: SessionProvider,
    now: std::time::SystemTime,
) -> AiProviderStat {
    let (id, name, first, hours, dirs): (_, _, _, _, &[(&str, u8)]) = match provider {
        SessionProvider::Gemini => ("gemini", "Gemini", "24h", 24, &[("tmp", 2)]),
        SessionProvider::Codex => (
            "codex",
            "Codex",
            "5h",
            5,
            &[("sessions", 3), ("archived_sessions", 0)],
        ),
    };
    let mut files = HashMap::new();
    let mut budget = 20_000;
    for (folder, depth) in dirs {
        if let Err(error) = collect_session_files(
            &root.join(folder),
            *depth,
            provider,
            &mut budget,
            &mut files,
        ) {
            return unavailable_stat(id, name, name, error);
        }
    }
    let (recent, week) = session_activity(&files, now, hours);
    activity_stat(
        id,
        name,
        (first, &format!("{recent} sessions")),
        ("7d", &format!("{week} sessions")),
        name,
        "Local activity estimated from changes to saved session files.",
    )
}

fn session_activity(
    files: &HashMap<String, std::time::SystemTime>,
    now: std::time::SystemTime,
    hours: u64,
) -> (usize, usize) {
    let age = |hours| std::time::Duration::from_secs(hours * 3600);
    let mut recent = 0;
    let mut week = 0;
    for &modified in files.values() {
        if let Ok(elapsed) = now.duration_since(modified) {
            recent += usize::from(elapsed <= age(hours));
            week += usize::from(elapsed <= age(24 * 7));
        }
    }
    (recent, week)
}

fn collect_session_files(
    root: &Path,
    depth: u8,
    provider: SessionProvider,
    budget: &mut u32,
    files: &mut HashMap<String, std::time::SystemTime>,
) -> Result<(), &'static str> {
    let unavailable = "Local session files could not be read.";
    let entries = match std::fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(_) => return Err(unavailable),
    };
    for entry in entries {
        *budget = budget
            .checked_sub(1)
            .ok_or("Local session history exceeds the scan limit.")?;
        let entry = entry.map_err(|_| unavailable)?;
        let kind = entry.file_type().map_err(|_| unavailable)?;
        let path = entry.path();
        if kind.is_dir() && depth > 0 && !kind.is_symlink() {
            collect_session_files(&path, depth - 1, provider, budget, files)?;
        } else if kind.is_file() {
            if let Some(id) = provider.session_id(&path) {
                let stamp = entry
                    .metadata()
                    .and_then(|metadata| metadata.modified())
                    .map_err(|_| unavailable)?;
                let current = files.entry(id.to_owned()).or_insert(stamp);
                *current = (*current).max(stamp);
            }
        }
    }
    Ok(())
}

pub fn ical(url: &str) -> Result<Vec<CalEvent>, String> {
    if url.is_empty() {
        return Ok(Vec::new());
    }
    let mut target = calendar_url(url)?;
    let client = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(8))
        .redirects(0)
        .build();
    for _ in 0..4 {
        let response = client
            .get(target.as_str())
            .call()
            .map_err(|error| service_error("Calendar", error))?;
        if (300..400).contains(&response.status()) {
            let location = response
                .header("Location")
                .ok_or("Calendar feed returned an invalid redirect.")?;
            target = target
                .join(location)
                .map_err(|_| "Calendar feed returned an invalid redirect.")?;
            target = calendar_url(target.as_str())?;
            continue;
        }
        let mut text = String::new();
        response
            .into_reader()
            .take(4 * 1024 * 1024 + 1)
            .read_to_string(&mut text)
            .map_err(|_| "Calendar feed could not be read as UTF-8.")?;
        if text.len() > 4 * 1024 * 1024 {
            return Err("Calendar feed exceeds the 4 MB limit.".into());
        }
        return parse_ical_at(&text, Utc::now());
    }
    Err("Calendar feed redirected too many times.".into())
}

fn calendar_url(value: &str) -> Result<tauri::Url, String> {
    let url = tauri::Url::parse(value).map_err(|_| "Enter a valid HTTPS calendar feed URL.")?;
    if url.scheme() != "https"
        || !url.has_host()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Calendar feeds require HTTPS without URL user information.".into());
    }
    Ok(url)
}

fn service_error(provider: &str, error: ureq::Error) -> String {
    match error {
        ureq::Error::Status(code, _) => format!("{provider} returned HTTP {code}."),
        ureq::Error::Transport(_) => format!("{provider} could not be reached."),
    }
}

fn event_property<'a>(
    properties: &'a [::ical::property::Property],
    name: &str,
) -> Option<&'a ::ical::property::Property> {
    properties
        .iter()
        .find(|property| property.name.eq_ignore_ascii_case(name))
}

fn property_value<'a>(properties: &'a [::ical::property::Property], name: &str) -> Option<&'a str> {
    event_property(properties, name)?.value.as_deref()
}

fn event_zone(
    property: &::ical::property::Property,
    fallback: rrule::Tz,
    aliases: &HashMap<String, String>,
) -> Result<rrule::Tz, String> {
    let name = property.params.as_ref().and_then(|items| {
        items.iter().find_map(|(name, values)| {
            name.eq_ignore_ascii_case("TZID")
                .then(|| values.first())
                .flatten()
        })
    });
    let Some(name) = name else {
        return Ok(fallback);
    };
    let name = aliases.get(name).unwrap_or(name);
    let tz = name
        .trim_start_matches('/')
        .parse::<chrono_tz::Tz>()
        .ok()
        .or_else(|| windows_zone(name).parse::<chrono_tz::Tz>().ok())
        .or_else(|| {
            name.char_indices()
                .filter(|(_, c)| *c == '/')
                .find_map(|(index, _)| name[index + 1..].parse::<chrono_tz::Tz>().ok())
        });
    tz.map(rrule::Tz::from)
        .ok_or_else(|| "Calendar feed contains an unsupported time zone.".into())
}

fn calendar_time(value: &str, zone: rrule::Tz) -> Result<DateTime<rrule::Tz>, String> {
    let (local, zone) = if let Some(utc) = value.strip_suffix('Z') {
        (
            chrono::NaiveDateTime::parse_from_str(utc, "%Y%m%dT%H%M%S").ok(),
            rrule::Tz::UTC,
        )
    } else if value.len() == 8 {
        (
            chrono::NaiveDate::parse_from_str(value, "%Y%m%d")
                .ok()
                .and_then(|date| date.and_hms_opt(0, 0, 0)),
            zone,
        )
    } else {
        (
            chrono::NaiveDateTime::parse_from_str(value, "%Y%m%dT%H%M%S").ok(),
            zone,
        )
    };
    let local = local.ok_or("Calendar feed contains an invalid date.")?;
    if let Some(date) = zone.from_local_datetime(&local).earliest() {
        return Ok(date);
    }
    // RFC 5545 uses the offset before a gap for explicit nonexistent local times.
    let earlier = local
        .checked_sub_signed(chrono::Duration::days(1))
        .and_then(|yesterday| zone.from_local_datetime(&yesterday).earliest())
        .ok_or("Calendar time could not be resolved.")?;
    let offset = i64::from(earlier.offset().fix().local_minus_utc());
    let utc = local
        .checked_sub_signed(chrono::Duration::seconds(offset))
        .ok_or("Calendar time is out of range.")?;
    Ok(zone.from_utc_datetime(&utc))
}

#[derive(Clone, Copy)]
struct EventLength {
    days: u64,
    seconds: i64,
}

impl EventLength {
    fn end(self, start: DateTime<rrule::Tz>) -> Option<DateTime<rrule::Tz>> {
        let local_end = start
            .naive_local()
            .checked_add_days(chrono::Days::new(self.days))?;
        let end = if self.days == 0 {
            start
        } else {
            start
                .timezone()
                .from_local_datetime(&local_end)
                .earliest()?
        };
        end.checked_add_signed(chrono::Duration::try_seconds(self.seconds)?)
    }

    fn parse(value: &str) -> Option<Self> {
        let rest = value.strip_prefix('+').unwrap_or(value).strip_prefix('P')?;
        let (dates, times) = rest.split_once('T').unwrap_or((rest, ""));
        let mut days = 0_u64;
        let mut seconds = 0_i64;
        if let Some(weeks) = dates.strip_suffix('W') {
            if !times.is_empty() {
                return None;
            }
            days = weeks.parse::<u64>().ok()?.checked_mul(7)?;
        } else if let Some(value) = dates.strip_suffix('D') {
            days = value.parse().ok()?;
        } else if !dates.is_empty() {
            return None;
        }
        let mut remaining = times;
        for (suffix, factor) in [('H', 3600), ('M', 60), ('S', 1)] {
            if let Some((count, rest)) = remaining.split_once(suffix) {
                let count = count.parse::<i64>().ok()?.checked_mul(factor)?;
                if count < 0 {
                    return None;
                }
                seconds = seconds.checked_add(count)?;
                remaining = rest;
            }
        }
        if (dates.is_empty() && times.is_empty()) || !remaining.is_empty() {
            return None;
        }
        Some(Self { days, seconds })
    }
}

fn event_length(
    properties: &[::ical::property::Property],
    start: DateTime<rrule::Tz>,
    zone: rrule::Tz,
    aliases: &HashMap<String, String>,
    all_day: bool,
) -> Result<EventLength, String> {
    if let Some(property) = event_property(properties, "DTEND") {
        let value = property
            .value
            .as_deref()
            .ok_or("Calendar event has an empty end date.")?;
        let end = calendar_time(value, event_zone(property, zone, aliases)?)?;
        if end < start {
            return Err("Calendar event ends before it starts.".into());
        }
        if all_day && value.len() == 8 {
            let days = (end.date_naive() - start.date_naive()).num_days();
            return Ok(EventLength {
                days: days as u64,
                seconds: 0,
            });
        }
        return Ok(EventLength {
            days: 0,
            seconds: (end - start).num_seconds(),
        });
    }
    if let Some(value) = property_value(properties, "DURATION") {
        return EventLength::parse(value)
            .ok_or_else(|| "Calendar event has an invalid duration.".into());
    }
    Ok(EventLength {
        days: u64::from(all_day),
        seconds: 0,
    })
}

fn parse_ical_at(text: &str, now: DateTime<Utc>) -> Result<Vec<CalEvent>, String> {
    let from = now - chrono::Duration::days(1);
    let through = now + chrono::Duration::days(45);
    let mut calendars =
        ::ical::IcalParser::new(std::io::Cursor::new(text.trim_start_matches('\u{feff}')))
            .peekable();
    if calendars.peek().is_none() {
        return Err("Calendar feed is empty or is not iCalendar.".into());
    }
    let mut output = Vec::new();
    let mut budget = 150_000u32;
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(3);
    for calendar in calendars {
        let calendar = calendar.map_err(|_| "Calendar feed is not valid iCalendar.")?;
        let aliases: HashMap<_, _> = calendar
            .timezones
            .iter()
            .filter_map(|timezone| {
                Some((
                    property_value(&timezone.properties, "TZID")?.to_owned(),
                    property_value(&timezone.properties, "X-LIC-LOCATION")?.to_owned(),
                ))
            })
            .collect();
        let fallback = property_value(&calendar.properties, "X-WR-TIMEZONE")
            .and_then(|zone| zone.parse::<chrono_tz::Tz>().ok())
            .map(rrule::Tz::from)
            .unwrap_or(rrule::Tz::LOCAL);
        let mut overrides = HashMap::new();
        for event in &calendar.events {
            let properties = &event.properties;
            if let (Some(uid), Some(recurrence)) = (
                property_value(properties, "UID"),
                event_property(properties, "RECURRENCE-ID"),
            ) {
                // A single unparsable override is skipped, not fatal to the feed.
                let stamp = recurrence.value.as_deref().and_then(|value| {
                    calendar_time(value, event_zone(recurrence, fallback, &aliases).ok()?)
                        .ok()
                        .map(|time| time.timestamp_millis())
                });
                if let Some(stamp) = stamp {
                    overrides
                        .entry(uid)
                        .or_insert_with(HashSet::new)
                        .insert(stamp);
                }
            }
        }

        for event in &calendar.events {
            // Each event expands independently: a bad event (unknown time zone,
            // backwards DTEND, invalid RRULE, ...) is skipped instead of
            // poisoning the whole feed with an error.
            let event_result: Result<(), String> = (|| {
                let props = &event.properties;
                if property_value(props, "STATUS")
                    .is_some_and(|status| status.eq_ignore_ascii_case("CANCELLED"))
                {
                    return Ok(());
                }
                let Some(property) = event_property(props, "DTSTART") else {
                    return Ok(());
                };
                let value = property
                    .value
                    .as_deref()
                    .ok_or("Calendar event has an empty start date.")?;
                let zone = event_zone(property, fallback, &aliases)?;
                let start = calendar_time(value, zone)?;
                let all_day = value.len() == 8;
                let length = event_length(props, start, zone, &aliases, all_day)?;
                let uid = property_value(props, "UID").filter(|uid| !uid.is_empty());
                let recurrence = event_property(props, "RECURRENCE-ID");
                let mut recurring = false;
                let mut set = rrule::RRuleSet::new(start).rdate(start);
                let mut period_ends = HashMap::new();

                for line in props {
                    let Some(value) = line.value.as_deref() else {
                        continue;
                    };
                    if line.name.eq_ignore_ascii_case("RRULE") {
                        let rule = value
                            .parse::<rrule::RRule<rrule::Unvalidated>>()
                            .and_then(|rule| rule.validate(start))
                            .map_err(|_| "Calendar feed contains an invalid recurrence rule.")?;
                        set = set.rrule(rule);
                        recurring = true;
                    } else if line.name.eq_ignore_ascii_case("EXDATE")
                        || line.name.eq_ignore_ascii_case("RDATE")
                    {
                        let value_zone = event_zone(line, start.timezone(), &aliases)?;
                        for date in value.split(',') {
                            if line.name.eq_ignore_ascii_case("EXDATE") {
                                set = set.exdate(calendar_time(date, value_zone)?);
                            } else {
                                let (explicit_start, explicit_end) = date
                                    .split_once('/')
                                    .map_or((date, None), |(start, end)| (start, Some(end)));
                                let occurrence = calendar_time(explicit_start, value_zone)?;
                                if let Some(explicit_end) = explicit_end {
                                    let end = if explicit_end.starts_with('P')
                                        || explicit_end.starts_with("+P")
                                    {
                                        EventLength::parse(explicit_end)
                                        .and_then(|duration| duration.end(occurrence))
                                        .ok_or(
                                            "Calendar recurrence period has an invalid duration.",
                                        )?
                                    } else {
                                        calendar_time(explicit_end, value_zone)?
                                    };
                                    if end <= occurrence {
                                        return Err(
                                        "Calendar recurrence period ends before or at its start."
                                            .into(),
                                    );
                                    }
                                    period_ends.insert(occurrence.timestamp_millis(), end);
                                }
                                set = set.rdate(occurrence);
                                recurring = true;
                            }
                        }
                    }
                }

                let title = property_value(props, "SUMMARY")
                    .filter(|title| !title.trim().is_empty())
                    .map(unescape_calendar_text)
                    .unwrap_or_else(|| "Busy".into());
                let override_stamp = recurrence
                    .map(|property| {
                        let value = property
                            .value
                            .as_deref()
                            .ok_or("Calendar override has an empty recurrence date.")?;
                        calendar_time(value, event_zone(property, fallback, &aliases)?)
                            .map(|d| d.timestamp_millis())
                    })
                    .transpose()?;
                let mut previous = None;
                let mut matches = 0;
                for occurrence in &set.limit() {
                    if occurrence > through {
                        break;
                    }
                    if std::time::Instant::now() > deadline {
                        return Err("Calendar recurrence exceeds the processing time limit.".into());
                    }
                    let stamp = occurrence.timestamp_millis();
                    if previous.replace(stamp) == Some(stamp)
                        || (recurrence.is_none()
                            && uid
                                .and_then(|uid| overrides.get(uid))
                                .is_some_and(|starts| starts.contains(&stamp)))
                    {
                        continue;
                    }
                    let end = period_ends
                        .get(&stamp)
                        .copied()
                        .or_else(|| length.end(occurrence))
                        .ok_or("Calendar event end is out of range.")?;
                    if end < from {
                        // Pre-window occurrences must not consume the expansion
                        // budget, or a long-running series exhausts it before
                        // reaching the visible window.
                        continue;
                    }
                    budget = budget
                        .checked_sub(1)
                        .ok_or("Calendar recurrence exceeds the expansion limit.")?;
                    let id = match uid {
                        Some(uid) if recurring || recurrence.is_some() => {
                            format!("{uid}@{}", override_stamp.unwrap_or(stamp))
                        }
                        Some(uid) => uid.to_owned(),
                        None => format!("calendar-{stamp}-{}", output.len()),
                    };
                    output.push(CalEvent {
                        id,
                        title: title.clone(),
                        start_ms: stamp,
                        end_ms: end.timestamp_millis(),
                        source: "calendar".into(),
                        all_day,
                    });
                    matches += 1;
                    if matches >= 256 {
                        break;
                    }
                }
                Ok(())
            })();
            if event_result.is_err() {
                continue;
            }
        }
        output.sort_by_key(|event| event.start_ms);
        output.truncate(256);
    }
    Ok(output)
}

fn unescape_calendar_text(value: &str) -> String {
    let mut result = String::with_capacity(value.len().min(256));
    let mut characters = value.chars();
    while result.len() < 512 {
        match characters.next() {
            Some('\\') => match characters.next() {
                Some('n' | 'N') => result.push('\n'),
                Some(character) => result.push(character),
                None => result.push('\\'),
            },
            Some(character) => result.push(character),
            None => break,
        }
    }
    result
}

pub fn city_clocks(zones: &[String]) -> Vec<(String, String, String)> {
    let now = Utc::now();
    zones
        .iter()
        .filter_map(|name| {
            let zone = chrono_tz::Tz::from_str(name).ok()?;
            let local: DateTime<chrono_tz::Tz> = now.with_timezone(&zone);
            let label = name.rsplit('/').next().unwrap_or(name).replace('_', " ");
            let hour = local.hour();
            let hour12 = if hour.is_multiple_of(12) {
                12
            } else {
                hour % 12
            };
            let text = format!(
                "{hour12}:{:02} {}",
                local.minute(),
                if hour < 12 { "AM" } else { "PM" }
            );
            Some((
                label,
                text,
                format_offset(local.offset().fix().local_minus_utc()),
            ))
        })
        .collect()
}

fn format_offset(seconds: i32) -> String {
    let sign = if seconds < 0 { '-' } else { '+' };
    let minutes = seconds.unsigned_abs() / 60;
    format!("{sign}{}:{:02}", minutes / 60, minutes % 60)
}

fn url_encode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => out.push(byte as char),
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

pub fn default_city_for_timezone() -> String {
    let name = iana_from_windows();
    match name.as_str() {
        "Europe/London" => "London",
        "Europe/Paris" | "Europe/Berlin" => "Paris",
        "America/New_York" => "New York",
        "America/Chicago" => "Chicago",
        "America/Denver" => "Denver",
        "America/Los_Angeles" => "Los Angeles",
        "Asia/Tokyo" => "Tokyo",
        "Asia/Singapore" => "Singapore",
        "Australia/Sydney" => "Sydney",
        "Africa/Lagos" => "Lagos",
        "Africa/Johannesburg" => "Johannesburg",
        "Africa/Nairobi" => "Nairobi",
        "Africa/Cairo" => "Cairo",
        "Africa/Casablanca" => "Casablanca",
        "Europe/Athens" => "Athens",
        "Europe/Helsinki" => "Helsinki",
        "Europe/Bucharest" => "Bucharest",
        "Europe/Moscow" => "Moscow",
        "Asia/Shanghai" => "Shanghai",
        "Asia/Kolkata" => "Kolkata",
        "Asia/Bangkok" => "Bangkok",
        "Asia/Seoul" => "Seoul",
        "Pacific/Auckland" => "Auckland",
        "America/Bogota" => "Bogota",
        "America/Sao_Paulo" => "Sao Paulo",
        "America/Argentina/Buenos_Aires" => "Buenos Aires",
        "Asia/Riyadh" => "Riyadh",
        "Asia/Dubai" => "Dubai",
        "Asia/Jerusalem" => "Jerusalem",
        "Europe/Istanbul" => "Istanbul",
        _ => "",
    }
    .to_string()
}

fn iana_from_windows() -> String {
    use windows::Win32::System::Time::GetDynamicTimeZoneInformation;
    unsafe {
        let mut info = windows::Win32::System::Time::DYNAMIC_TIME_ZONE_INFORMATION::default();
        if GetDynamicTimeZoneInformation(&mut info) == u32::MAX {
            return String::new();
        }
        let end = info
            .TimeZoneKeyName
            .iter()
            .position(|c| *c == 0)
            .unwrap_or(info.TimeZoneKeyName.len());
        let key = String::from_utf16_lossy(&info.TimeZoneKeyName[..end]);
        windows_zone(&key).to_owned()
    }
}

fn windows_zone(key: &str) -> &'static str {
    match key {
        "GMT Standard Time" => "Europe/London",
        "Romance Standard Time" | "W. Europe Standard Time" => "Europe/Paris",
        "Central Europe Standard Time" => "Europe/Berlin",
        "Eastern Standard Time" => "America/New_York",
        "Central Standard Time" => "America/Chicago",
        "Mountain Standard Time" => "America/Denver",
        "Pacific Standard Time" => "America/Los_Angeles",
        "Tokyo Standard Time" => "Asia/Tokyo",
        "Singapore Standard Time" => "Asia/Singapore",
        "AUS Eastern Standard Time" => "Australia/Sydney",
        "W. Central Africa Standard Time" => "Africa/Lagos",
        "South Africa Standard Time" => "Africa/Johannesburg",
        "E. Africa Standard Time" => "Africa/Nairobi",
        "Egypt Standard Time" => "Africa/Cairo",
        "Morocco Standard Time" => "Africa/Casablanca",
        "GTB Standard Time" => "Europe/Athens",
        "FLE Standard Time" => "Europe/Helsinki",
        "E. Europe Standard Time" => "Europe/Bucharest",
        "Russian Standard Time" => "Europe/Moscow",
        "China Standard Time" => "Asia/Shanghai",
        "India Standard Time" => "Asia/Kolkata",
        "SE Asia Standard Time" => "Asia/Bangkok",
        "Korea Standard Time" => "Asia/Seoul",
        "New Zealand Standard Time" => "Pacific/Auckland",
        "SA Pacific Standard Time" => "America/Bogota",
        "SA Eastern Standard Time" => "America/Sao_Paulo",
        "Argentina Standard Time" => "America/Argentina/Buenos_Aires",
        "Arab Standard Time" => "Asia/Riyadh",
        "Arabian Standard Time" => "Asia/Dubai",
        "Israel Standard Time" => "Asia/Jerusalem",
        "Turkey Standard Time" => "Europe/Istanbul",
        _ => "",
    }
}

#[cfg(test)]
mod tests {
    use super::parse_ical_at;
    use chrono::Utc;

    #[test]
    fn reads_a_basic_event() {
        let day = Utc::now().format("%Y%m%d").to_string();
        let text = format!(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:abc\nSUMMARY:Standup\nDTSTART:{day}T150000Z\nDTEND:{day}T153000Z\nEND:VEVENT\nEND:VCALENDAR\n"
        );
        let events = parse_ical_at(&text, Utc::now()).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].title, "Standup");
        assert_eq!(events[0].id, "abc");
    }

    #[test]
    fn reads_tokyo_event_as_the_corresponding_utc_time() {
        let target = Utc::now() + chrono::Duration::days(1);
        let date = target.format("%Y%m%d");
        let expected = chrono::DateTime::parse_from_rfc3339(&format!(
            "{}T04:00:00Z",
            target.format("%Y-%m-%d")
        ))
        .unwrap();
        let text = format!(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:tokyo\nDTSTART;TZID=Asia/Tokyo:{date}T130000\nEND:VEVENT\nEND:VCALENDAR\n"
        );
        let events = parse_ical_at(&text, Utc::now()).unwrap();
        assert_eq!(events[0].start_ms, expected.timestamp_millis());
    }

    #[test]
    fn finds_future_occurrences_for_a_weekly_event_started_in_the_past() {
        let past = Utc::now() - chrono::Duration::days(14);
        let date = past.format("%Y%m%d");
        let text = format!(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:weekly\nSUMMARY:Weekly review\nDTSTART:{date}T150000Z\nDTEND:{date}T153000Z\nRRULE:FREQ=WEEKLY\nEND:VEVENT\nEND:VCALENDAR\n"
        );
        let events = parse_ical_at(&text, Utc::now()).unwrap();
        assert!(events
            .iter()
            .any(|event| event.start_ms > Utc::now().timestamp_millis()));
    }

    #[test]
    fn keeps_quarter_hour_world_clock_offsets() {
        assert_eq!(super::city_clocks(&["Asia/Kathmandu".into()])[0].2, "+5:45");
    }

    #[test]
    fn expands_series_with_dst_exclusions_and_a_moved_occurrence() {
        let anchor = instant("2026-03-07T00:00:00Z");
        let text = concat!(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:weekly\nSUMMARY:Review\n",
            "DTSTART;TZID=America/New_York:20260301T090000\n",
            "DTEND;TZID=America/New_York:20260301T100000\n",
            "RRULE:FREQ=WEEKLY;COUNT=4\nEXDATE;TZID=America/New_York:20260308T090000\n",
            "END:VEVENT\nBEGIN:VEVENT\nUID:weekly\nSUMMARY:Moved review\n",
            "RECURRENCE-ID;TZID=America/New_York:20260315T090000\n",
            "DTSTART;TZID=America/New_York:20260315T100000\n",
            "DURATION:PT1H\nEND:VEVENT\nEND:VCALENDAR\n"
        );

        let events = parse_ical_at(text, anchor).unwrap();
        let starts: Vec<_> = events.iter().map(|event| event.start_ms).collect();
        assert_eq!(
            starts,
            [
                instant("2026-03-15T14:00:00Z").timestamp_millis(),
                instant("2026-03-22T13:00:00Z").timestamp_millis(),
            ]
        );
        assert_eq!(events[0].title, "Moved review");
        assert_ne!(events[0].id, events[1].id);
    }

    #[test]
    fn treats_an_all_day_event_as_one_local_day_across_dst() {
        let text = concat!(
            "BEGIN:VCALENDAR\nX-WR-TIMEZONE:America/New_York\nBEGIN:VEVENT\n",
            "UID:conference\nDTSTART;VALUE=DATE:20260308\nEND:VEVENT\nEND:VCALENDAR\n"
        );
        let events = parse_ical_at(text, instant("2026-03-07T00:00:00Z")).unwrap();
        let day = &events[0];
        assert!(day.all_day);
        assert_eq!(
            day.start_ms,
            instant("2026-03-08T05:00:00Z").timestamp_millis()
        );
        assert_eq!(day.end_ms - day.start_ms, 23 * 3600 * 1000);
    }

    #[test]
    fn preserves_explicit_ends_and_durations_on_rdate_periods() {
        let text = concat!(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:periods\nDTSTART:20260308T090000Z\n",
            "DTEND:20260308T100000Z\n",
            "RDATE;VALUE=PERIOD:20260310T090000Z/20260310T120000Z,20260312T090000Z/PT2H\n",
            "END:VEVENT\nEND:VCALENDAR\n"
        );
        let events = parse_ical_at(text, instant("2026-03-07T00:00:00Z")).unwrap();
        let durations: Vec<_> = events
            .iter()
            .map(|event| (event.end_ms - event.start_ms) / 3600000)
            .collect();
        assert_eq!(durations, [1, 3, 2]);
    }

    #[test]
    fn filters_forecast_by_instant_and_formats_labels_in_the_city_timezone() {
        let expired = instant("2026-03-07T15:00:00Z").timestamp();
        let current = instant("2026-03-07T16:00:00Z").timestamp();
        let sunrise = instant("2026-03-07T21:13:00Z").timestamp();
        let body = serde_json::json!({
            "timezone": "Asia/Tokyo",
            "current": {"temperature_2m": 11.0, "weather_code": 45, "wind_speed_10m": 8.0,
                "relative_humidity_2m": 55.0, "precipitation": 0.0},
            "hourly": {"time": [expired, current], "temperature_2m": [10.0, 11.0], "weather_code": [0, 45]},
            "daily": {"time": [expired], "temperature_2m_max": [12.0], "temperature_2m_min": [4.0],
                "weather_code": [45], "sunrise": [sunrise], "sunset": [null]}
        });
        let weather = super::forecast(
            "Tokyo",
            serde_json::from_value(body).unwrap(),
            instant("2026-03-07T16:30:00Z"),
        )
        .unwrap();
        assert_eq!(weather.hourly.len(), 1);
        assert_eq!(weather.hourly[0].label, "01:00");
        assert_eq!(weather.daily[0].label, "Sun");
        assert_eq!(weather.sunrise, "06:13");
        assert!(weather.sunset.is_empty());
    }

    #[test]
    fn one_bad_calendar_event_does_not_poison_the_feed() {
        let text = concat!(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:good\nSUMMARY:Good\n",
            "DTSTART:20260308T090000Z\nDTEND:20260308T100000Z\nEND:VEVENT\n",
            "BEGIN:VEVENT\nUID:bad-zone\nSUMMARY:Bad zone\n",
            "DTSTART;TZID=Customized Time Zone:20260308T090000\nEND:VEVENT\n",
            "BEGIN:VEVENT\nUID:backwards\nSUMMARY:Backwards\n",
            "DTSTART:20260308T100000Z\nDTEND:20260308T090000Z\nEND:VEVENT\n",
            "END:VCALENDAR\n"
        );
        let events = parse_ical_at(text, instant("2026-03-07T00:00:00Z")).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].title, "Good");
    }

    #[test]
    fn weather_today_row_with_null_fields_is_not_replaced_by_tomorrow() {
        let today = instant("2026-03-07T15:00:00Z").timestamp();
        let tomorrow = instant("2026-03-08T15:00:00Z").timestamp();
        let sunrise = instant("2026-03-07T21:13:00Z").timestamp();
        let body = serde_json::json!({
            "timezone": "Asia/Tokyo",
            "current": {"temperature_2m": 11.0, "weather_code": 45, "wind_speed_10m": 8.0,
                "relative_humidity_2m": 55.0, "precipitation": 0.0},
            "hourly": {"time": [today], "temperature_2m": [10.0], "weather_code": [0]},
            "daily": {"time": [today, tomorrow], "temperature_2m_max": [null, 20.0],
                "temperature_2m_min": [4.0, 9.0], "weather_code": [45, 0],
                "sunrise": [sunrise, sunrise], "sunset": [null, null]}
        });
        let result = super::forecast(
            "Tokyo",
            serde_json::from_value(body).unwrap(),
            instant("2026-03-07T16:30:00Z"),
        );
        // Today's hi/lo must never silently become tomorrow's; surface an error instead.
        assert!(result.is_err());
    }

    #[test]
    fn treats_identical_currency_pairs_as_one_and_rejects_invalid_codes() {
        let quote = super::currency(" usd ", "USD", 25.0);
        assert_eq!(quote.from, "USD");
        assert_eq!(quote.rate, 1.0);
        assert_eq!(quote.amount, 25.0);
        assert!(quote.error.is_none());
        assert!(super::currency("INVALID", "USD", 25.0).error.is_some());
    }

    #[test]
    fn calculates_only_the_current_github_streak_and_validates_the_payload() {
        let today = instant("2026-11-27T00:00:00Z").date_naive();
        let calendar = |days| {
            serde_json::json!({"data": {"viewer": {
                "login": "sample",
                "contributionsCollection": {"contributionCalendar": {
                    "totalContributions": 3,
                    "weeks": [{"contributionDays": days}]
                }}
            }}})
        };
        let previous_streak = calendar(serde_json::json!([
            {"date": "2026-11-20", "contributionCount": 2},
            {"date": "2026-11-21", "contributionCount": 1},
            {"date": "2026-11-26", "contributionCount": 0}
        ]));
        assert_eq!(
            super::github_calendar(&previous_streak, today)
                .unwrap()
                .streak,
            0
        );

        let current_streak = calendar(serde_json::json!([
            {"date": "2026-11-26", "contributionCount": 2},
            {"date": "2026-11-23", "contributionCount": 1},
            {"date": "2026-11-25", "contributionCount": 1}
        ]));
        assert_eq!(
            super::github_calendar(&current_streak, today)
                .unwrap()
                .streak,
            2
        );
        assert!(super::github_calendar(&serde_json::json!({}), today).is_err());
    }

    #[test]
    fn counts_only_the_last_seven_calendar_days_for_local_claude_activity() {
        let today = instant("2026-11-27T00:00:00Z").date_naive();
        let payload = serde_json::json!({"dailyActivity": [
            {"date": "2026-11-27", "messageCount": 2},
            {"date": "2026-11-29", "messageCount": 8},
            {"date": "2026-11-20", "messageCount": 8},
            {"date": "2026-11-21", "messageCount": 3}
        ]});
        let (today, week, _) = super::claude_stats(&payload, today).unwrap();
        assert_eq!((today, week), (2, 5));
    }

    #[test]
    fn matches_session_history_and_applies_the_five_hour_window() {
        use std::time::{Duration, SystemTime};
        let codex = super::SessionProvider::Codex;
        assert_eq!(
            codex.session_id(std::path::Path::new(
                "rollout-2026-11-27T12-34-56-fixture_session.jsonl"
            )),
            Some("fixture")
        );
        assert!(codex
            .session_id(std::path::Path::new("config.json"))
            .is_none());
        assert!(super::SessionProvider::Gemini
            .session_id(std::path::Path::new("chats/session-fixture.jsonl"))
            .is_some());
        assert!(super::SessionProvider::Gemini
            .session_id(std::path::Path::new("project/session-fixture.jsonl"))
            .is_none());

        let now = SystemTime::UNIX_EPOCH + Duration::from_secs(3600 * 24 * 14);
        let sessions = std::collections::HashMap::from([
            ("recent".into(), now - Duration::from_secs(3600 * 4)),
            ("six-hours".into(), now - Duration::from_secs(3600 * 6)),
            ("old".into(), now - Duration::from_secs(3600 * 24 * 8)),
        ]);
        assert_eq!(super::session_activity(&sessions, now, 5), (1, 2));
    }

    fn instant(value: &str) -> chrono::DateTime<Utc> {
        chrono::DateTime::parse_from_rfc3339(value)
            .unwrap()
            .with_timezone(&Utc)
    }
}
