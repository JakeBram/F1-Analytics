// OpenF1 & Jolpi Ergast Analytics Dashboard - Main Logic

// API Configuration
const API_BASE = 'https://api.openf1.org/v1';
const JOLPI_BASE = 'https://api.jolpi.ca/ergast/f1';
const DEFAULT_SESSION_KEY = 9472; // 2024 Bahrain GP Race
const DEFAULT_YEAR = '2026';

// Global Caches
const championshipCache = {};
const seasonStoryCache = {};
let driversStoryChartInstance = null;
let constructorsStoryChartInstance = null;
let lapAnalyticsSectorChartInstance = null;
const trackLocationCache = {};
const lapAnalyticsState = {
  driverA: null,
  modeA: 'FASTEST',
  tireA: 'ALL',
  driverB: null,
  modeB: 'AVERAGE',
  tireB: 'ALL',
  initialized: false
};

const lapAnimation = {
  active: false,
  timerId: null,
  maxTime: 0,
  currentTime: 0,
  pointsA: [],
  pointsB: [],
  colorA: '',
  colorB: '',
  acronymA: '',
  acronymB: '',
  statsA: null,
  statsB: null,
  canvas: null
};

let trackZoom = 1.0;
let trackPanX = 0;
let trackPanY = 0;
let isPanningTrack = false;
let panStartX = 0;
let panStartY = 0;

// Official F1 Team Hex Colors
const TEAM_HEX_MAP = {
  'Red Bull': '3671c6',
  'Red Bull Racing': '3671c6',
  'McLaren': 'ff8000',
  'Ferrari': 'e8002d',
  'Mercedes': '27f4d2',
  'Aston Martin': '229971',
  'Alpine': '0093cc',
  'Williams': '64c4ff',
  'RB': '6692ff',
  'Racing Bulls': '6692ff',
  'AlphaTauri': '6692ff',
  'Sauber': '52e252',
  'Kick Sauber': '52e252',
  'Alfa Romeo': '900000',
  'Haas': 'b6babd',
  'Cadillac': 'd1b26f',
  'Audi': 'eb4526'
};

// Friendly Team Names Normalizer
function getFriendlyTeamName(rawName) {
  if (!rawName) return 'Team';
  const name = rawName.trim();
  const lower = name.toLowerCase();

  if (lower.includes('red bull') || lower.includes('oracle red bull')) return 'Red Bull Racing';
  if (lower.includes('mclaren')) return 'McLaren';
  if (lower.includes('ferrari')) return 'Ferrari';
  if (lower.includes('mercedes')) return 'Mercedes';
  if (lower.includes('racing bulls') || lower.includes('rb f1') || lower.startsWith('rb ') || lower === 'rb') return 'Racing Bulls';
  if (lower.includes('alphatauri')) return 'AlphaTauri';
  if (lower.includes('aston martin')) return 'Aston Martin';
  if (lower.includes('alpine')) return 'Alpine';
  if (lower.includes('williams')) return 'Williams';
  if (lower.includes('haas')) return 'Haas';
  if (lower.includes('cadillac')) return 'Cadillac';
  if (lower.includes('audi')) return 'Audi';
  if (lower.includes('kick sauber') || lower.includes('sauber')) return 'Sauber';
  if (lower.includes('alfa romeo')) return 'Alfa Romeo';
  if (lower.includes('renault')) return 'Renault';
  if (lower.includes('racing point')) return 'Racing Point';
  if (lower.includes('force india')) return 'Force India';
  if (lower.includes('toro rosso')) return 'Toro Rosso';

  // Generic cleanup: strip 'F1 Team', 'Formula 1 Team', 'Racing Team'
  return name
    .replace(/\s+f1\s+team/gi, '')
    .replace(/\s+formula\s+1\s+team/gi, '')
    .replace(/\s+racing\s+team/gi, '')
    .replace(/\s+team/gi, '')
    .trim() || name;
}

// Active year's dynamic roster: acronym -> { number, color, team, points }
let activeYearRoster = {};

// Hand-curated F1 team color pairings inspired by F1 dataviz community standards.
// Teammate 1 (highest points) gets primary; Teammate 2 gets secondary.
const TEAM_COLORS_MAP = {
  'Red Bull': { primary: '#3671c6', secondary: '#f97316' }, // Blue & Yellow/Orange
  'Red Bull Racing': { primary: '#3671c6', secondary: '#f97316' },
  'McLaren': { primary: '#ff8000', secondary: '#47c0ff' },  // Papaya & Gulf Blue
  'Ferrari': { primary: '#e8002d', secondary: '#ffffff' },  // Red & White
  'Mercedes': { primary: '#27f4d2', secondary: '#c8c8c8' }, // Teal & Silver
  'Aston Martin': { primary: '#229971', secondary: '#c9f227' }, // Green & Lime Green
  'Alpine': { primary: '#0093cc', secondary: '#ff80b0' },   // Blue & Pink
  'Williams': { primary: '#005aff', secondary: '#64c4ff' }, // Dark Blue & Sky Blue
  'RB': { primary: '#6692ff', secondary: '#ffffff' },       // Blue & White
  'Racing Bulls': { primary: '#6692ff', secondary: '#ffffff' },
  'Sauber': { primary: '#52e252', secondary: '#000000' },    // Green & Black
  'Kick Sauber': { primary: '#52e252', secondary: '#000000' },
  'Alfa Romeo': { primary: '#900000', secondary: '#ffffff' },
  'Haas': { primary: '#b6babd', secondary: '#e10600' },     // Grey & Red
  'Haas F1 Team': { primary: '#b6babd', secondary: '#e10600' },
  'Audi': { primary: '#eb4526', secondary: '#000000' }      // Red & Black
};

// Generates an alternate color by adjusting lightness if not in curated map
function getAlternateColor(hex) {
  if (!hex.startsWith('#')) hex = '#' + hex;
  let r = parseInt(hex.slice(1, 3), 16) / 255;
  let g = parseInt(hex.slice(3, 5), 16) / 255;
  let b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, l = (max + min) / 2;
  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  const targetL = l > 0.5 ? Math.max(0.2, l - 0.25) : Math.min(0.8, l + 0.25);
  const q = targetL < 0.5 ? targetL * (1 + s) : targetL + s - targetL * s;
  const p = 2 * targetL - q;
  const hue2rgb = t => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  const newR = Math.round(hue2rgb(h + 1/3) * 255);
  const newG = Math.round(hue2rgb(h) * 255);
  const newB = Math.round(hue2rgb(h - 1/3) * 255);
  return '#' + ((1 << 24) + (newR << 16) + (newG << 8) + newB).toString(16).slice(1);
}

// Dynamically updates year-tied roster, driver numbers & points-based teammate colors
async function updateActiveYearRoster(year) {
  setStatus(`Updating dynamic F1 roster for ${year}...`, true);
  
  // 1. Get standings points
  let standings = championshipCache[year];
  if (!standings) {
    standings = await loadSeasonStandingsFromErgast(year);
    if (standings) {
      championshipCache[year] = standings;
    }
  }
  
  if (!standings) {
    activeYearRoster = {};
    setStatus('Ready');
    return;
  }

  // 2. Fetch driver numbers from first race of this season
  let sessionKey = null;
  const yearSessions = state.sessions.filter(s => s.year === parseInt(year));
  if (yearSessions.length > 0) {
    const races = yearSessions.filter(s => s.session_name === 'Race');
    races.sort((a, b) => new Date(a.date_start) - new Date(b.date_start));
    sessionKey = races.length > 0 ? races[0].session_key : yearSessions[0].session_key;
  }

  let openF1Drivers = [];
  if (sessionKey) {
    openF1Drivers = await fetchJSONSafely('drivers', { session_key: sessionKey });
  }

  const openF1Map = {};
  openF1Drivers.forEach(d => {
    openF1Map[d.name_acronym] = {
      number: d.driver_number,
      team_name: d.team_name,
      team_colour: d.team_colour ? `#${d.team_colour}` : null
    };
  });

  // Group standings by team
  const teamGroups = {};
  standings.driversList.forEach(d => {
    const matched = openF1Map[d.acronym];
    const team = matched?.team_name || d.team;
    if (!teamGroups[team]) teamGroups[team] = [];
    teamGroups[team].push(d);
  });

  const roster = {};
  Object.keys(teamGroups).forEach(teamName => {
    const drivers = teamGroups[teamName];
    // Sort descending by total season points
    drivers.sort((a, b) => b.points - a.points);

    // Get curated team colors if defined
    let teamColors = null;
    for (const key of Object.keys(TEAM_COLORS_MAP)) {
      if (teamName.toLowerCase().includes(key.toLowerCase()) || key.toLowerCase().includes(teamName.toLowerCase())) {
        teamColors = TEAM_COLORS_MAP[key];
        break;
      }
    }

    let primary = '#777777';
    let secondary = '#b6babd';
    if (teamColors) {
      primary = teamColors.primary;
      secondary = teamColors.secondary;
    } else {
      for (const d of drivers) {
        if (openF1Map[d.acronym]?.team_colour) {
          primary = openF1Map[d.acronym].team_colour;
          secondary = getAlternateColor(primary);
          break;
        }
      }
    }

    drivers.forEach((driver, idx) => {
      const color = idx === 0 ? primary : secondary;
      const matched = openF1Map[driver.acronym];
      const number = matched?.number || driver.driver_number;
      roster[driver.acronym] = {
        number,
        color,
        team: teamName,
        points: driver.points
      };
    });
  });

  activeYearRoster = roster;
  setStatus(`Loaded roster for ${year}`, false);
}

function getDriverDetails(acronym, year, fallbackNum = '', fallbackColor = '#777777') {
  const cleanAcronym = (acronym || '').toUpperCase();
  const entry = activeYearRoster[cleanAcronym];
  if (entry) {
    return {
      number: entry.number || fallbackNum || '',
      color: entry.color || fallbackColor,
      team: entry.team || ''
    };
  }
  return {
    number: fallbackNum || '',
    color: fallbackColor,
    team: ''
  };
}

// Compound colors matching F1 standards
const COMPOUND_COLORS = {
  'SOFT': '#ef4444',        // Red
  'MEDIUM': '#eab308',      // Yellow
  'HARD': '#f3f4f6',        // White/Light Gray
  'INTERMEDIATE': '#22c55e',// Green
  'WET': '#3b82f6',         // Blue
  'UNKNOWN': '#6b7280'      // Gray
};

// Application State
const state = {
  meetings: [],
  sessions: [],
  selectedSession: null,
  drivers: [],
  selectedDrivers: new Set(),
  selectedChampDrivers: new Set(),
  selectedChampConstructors: new Set(),
  laps: [],
  stints: [],
  pitStops: [],
  weather: [],
  raceEvents: [],
  rainStats: null,
  eventMarkers: [],
  showWeatherOverlay: true,
  showEventMarkers: true,
  capOutliers: true,
  charts: {
    pace: null,
    stints: null
  }
};

// Helper: Format lap duration (seconds) to m:ss.SSS
function formatLapTime(seconds) {
  if (!seconds || isNaN(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.round((seconds - Math.floor(seconds)) * 1000);
  return `${m}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

// Helper: Sleep for ms
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Helper: Fetch JSON from API safely, checking for status and network errors with retry on 429
async function fetchJSONSafely(endpoint, params = {}, retries = 4) {
  const url = new URL(`${API_BASE}/${endpoint}`);
  Object.keys(params).forEach(key => {
    const val = params[key];
    if (val !== undefined && val !== null && !Number.isNaN(val)) {
      url.searchParams.append(key, val);
    }
  });

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url);
      if (response.status === 429) {
        if (attempt < retries) {
          const delay = 400 * Math.pow(1.5, attempt);
          console.warn(`Rate limited (429) on ${url}. Retrying in ${Math.round(delay)}ms... (Attempt ${attempt + 1}/${retries})`);
          await sleep(delay);
          continue;
        }
      }
      if (!response.ok) {
        console.warn(`API returned status ${response.status} for ${url}`);
        return [];
      }
      const contentType = response.headers.get("content-type");
      if (!contentType || !contentType.includes("application/json")) {
        console.warn(`API returned non-JSON content type for ${url}`);
        return [];
      }
      return await response.json();
    } catch (error) {
      if (attempt < retries) {
        await sleep(300 * (attempt + 1));
        continue;
      }
      console.error(`Error fetching ${url}:`, error);
      return [];
    }
  }
  return [];
}

// UI Status Helpers
function setStatus(text, isLoading = false) {
  const statusText = document.getElementById('status-text');
  const spinner = document.getElementById('loading-spinner');
  
  statusText.textContent = text;
  if (isLoading) {
    spinner.classList.remove('hidden');
  } else {
    spinner.classList.add('hidden');
  }
}

// Init Function
document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  await loadInitialSetup();
});

// Setup Events
function setupEventListeners() {
  document.getElementById('year-select').addEventListener('change', handleYearChange);
  document.getElementById('meeting-select').addEventListener('change', handleMeetingChange);
  document.getElementById('session-select').addEventListener('change', handleSessionChange);
  document.getElementById('driver-search').addEventListener('input', handleDriverSearch);
  document.getElementById('toggle-outliers-btn').addEventListener('click', handleToggleOutliers);
  
  // Weather & Events overlay toggles (buttons exist in HTML added below)
  document.addEventListener('click', e => {
    if (e.target.closest('#toggle-weather-btn')) {
      state.showWeatherOverlay = !state.showWeatherOverlay;
      e.target.closest('#toggle-weather-btn').classList.toggle('btn-active', state.showWeatherOverlay);
      renderPaceChart();
    }
    if (e.target.closest('#toggle-events-btn')) {
      state.showEventMarkers = !state.showEventMarkers;
      e.target.closest('#toggle-events-btn').classList.toggle('btn-active', state.showEventMarkers);
      renderPaceChart();
    }
  });
  
  document.getElementById('select-all-btn').addEventListener('click', () => {
    const year = document.getElementById('year-select')?.value || '2024';
    if (activeTabId === 'panel-drivers-champ') {
      const driversList = championshipCache[year]?.driversList || [];
      driversList.forEach(d => state.selectedChampDrivers.add(d.acronym));
      updateDriverListUI();
      if (seasonStoryCache[year]) renderSeasonStoryCharts(seasonStoryCache[year]);
    } else if (activeTabId === 'panel-constructors-champ') {
      const constructorsList = championshipCache[year]?.constructorsList || [];
      constructorsList.forEach(c => state.selectedChampConstructors.add(c.team));
      updateDriverListUI();
      if (seasonStoryCache[year]) renderSeasonStoryCharts(seasonStoryCache[year]);
    } else {
      state.drivers.forEach(d => state.selectedDrivers.add(d.driver_number));
      updateDriverListUI();
      renderCharts();
    }
  });

  document.getElementById('clear-all-btn').addEventListener('click', () => {
    const year = document.getElementById('year-select')?.value || '2024';
    if (activeTabId === 'panel-drivers-champ') {
      state.selectedChampDrivers.clear();
      updateDriverListUI();
      if (seasonStoryCache[year]) renderSeasonStoryCharts(seasonStoryCache[year]);
    } else if (activeTabId === 'panel-constructors-champ') {
      state.selectedChampConstructors.clear();
      updateDriverListUI();
      if (seasonStoryCache[year]) renderSeasonStoryCharts(seasonStoryCache[year]);
    } else {
      state.selectedDrivers.clear();
      updateDriverListUI();
      renderCharts();
    }
  });

  // Collapsible sidebar for narrow layouts
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  const sidebarEl = document.querySelector('.sidebar-card');
  if (toggleBtn && sidebarEl) {
    if (window.innerWidth <= 1024) {
      sidebarEl.classList.add('collapsed');
      const icon = toggleBtn.querySelector('i');
      if (icon) icon.className = 'fa-solid fa-chevron-down';
    }
    toggleBtn.addEventListener('click', () => {
      sidebarEl.classList.toggle('collapsed');
      const icon = toggleBtn.querySelector('i');
      if (icon) {
        if (sidebarEl.classList.contains('collapsed')) {
          icon.className = 'fa-solid fa-chevron-down';
        } else {
          icon.className = 'fa-solid fa-chevron-up';
        }
      }
    });
  }
  
  setupTabListeners();
}

// Load sessions and meetings for the default year on start
async function loadInitialSetup() {
  setStatus('Loading sessions list...', true);
  try {
    // We fetch sessions of the selected year
    const year = document.getElementById('year-select').value;
    await fetchSessionsForYear(year);
    
    // Select default meeting/session
    const meetingSelect = document.getElementById('meeting-select');
    const sessionSelect = document.getElementById('session-select');
    
    let defaultSession;
    
    // If we loaded 2024, try to look for our DEFAULT_SESSION_KEY (9472)
    if (year === '2024') {
      defaultSession = state.sessions.find(s => s.session_key === DEFAULT_SESSION_KEY);
    }
    
    // If not found (or another year), find the latest completed session of that year
    if (!defaultSession && state.sessions.length > 0) {
      const now = new Date();
      const completed = state.sessions.filter(s => new Date(s.date_end) < now);
      
      if (completed.length > 0) {
        // Sort by date descending to get the most recent event first
        completed.sort((a, b) => new Date(b.date_start) - new Date(a.date_start));
        // Prefer the Race of the latest meeting if it exists
        const latestMeetingKey = completed[0].meeting_key;
        const latestMeetingSessions = completed.filter(s => s.meeting_key === latestMeetingKey);
        defaultSession = latestMeetingSessions.find(s => s.session_name === 'Race') || latestMeetingSessions[0];
      } else {
        defaultSession = state.sessions[0];
      }
    }

    // If still no sessions found (e.g. 2026 has no data yet in OpenF1), gracefully fall back to 2024
    if (!defaultSession && year !== '2024') {
      console.warn(`No sessions found for ${year}, falling back to 2024 default session`);
      const yearSelect = document.getElementById('year-select');
      if (yearSelect) yearSelect.value = '2024';
      await fetchSessionsForYear('2024');
      defaultSession = state.sessions.find(s => s.session_key === DEFAULT_SESSION_KEY) || state.sessions[0];
    }
    
    if (defaultSession) {
      meetingSelect.value = defaultSession.meeting_key;
      // Trigger session population
      populateSessionsDropdown(defaultSession.meeting_key);
      sessionSelect.value = defaultSession.session_key;
      
      // Load the data
      await loadSessionData(defaultSession.session_key);
    } else {
      // Fallback: select first items
      if (meetingSelect.options.length > 0) {
        meetingSelect.selectedIndex = 0;
        populateSessionsDropdown(meetingSelect.value);
        if (sessionSelect.options.length > 0) {
          sessionSelect.selectedIndex = 0;
          await loadSessionData(sessionSelect.value);
        }
      }
    }

    // Preload last 3 seasons (2024, 2023, 2022) championship standings and story graphs in background
    preloadLast3Seasons();
  } catch (error) {
    console.error(error);
    setStatus('Error loading initial sessions', false);
  }
}

// Fetch sessions list for a specific year
async function fetchSessionsForYear(year) {
  const data = await fetchJSONSafely('sessions', { year });
  
  state.sessions = data;
  
  // Extract unique meetings (Grand Prix events)
  const uniqueMeetings = [];
  const seenMeetings = new Set();
  
  data.forEach(session => {
    if (!seenMeetings.has(session.meeting_key)) {
      seenMeetings.add(session.meeting_key);
      uniqueMeetings.push({
        meeting_key: session.meeting_key,
        meeting_name: session.meeting_name || `${session.country_name} GP`,
        country_name: session.country_name,
        circuit_short_name: session.circuit_short_name,
        date_start: new Date(session.date_start)
      });
    }
  });
  
  // Sort meetings by date ascending
  uniqueMeetings.sort((a, b) => a.date_start - b.date_start);
  state.meetings = uniqueMeetings;
  
  populateMeetingsDropdown();

  // Compute dynamic driver colors and numbers based on standings points and first race session
  await updateActiveYearRoster(year);
}

function populateMeetingsDropdown() {
  const select = document.getElementById('meeting-select');
  select.innerHTML = '';
  
  state.meetings.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.meeting_key;
    opt.textContent = `${m.meeting_name} (${m.circuit_short_name})`;
    select.appendChild(opt);
  });
  
  select.disabled = false;
}

function populateSessionsDropdown(meetingKey) {
  const select = document.getElementById('session-select');
  select.innerHTML = '';
  
  const mKey = parseInt(meetingKey);
  const filtered = state.sessions.filter(s => s.meeting_key === mKey);
  
  // Sort sessions: Practice -> Qualifying -> Race
  const sessionOrder = { 'Practice 1': 1, 'Practice 2': 2, 'Practice 3': 3, 'Qualifying': 4, 'Sprint': 5, 'Race': 6 };
  filtered.sort((a, b) => {
    const orderA = sessionOrder[a.session_name] || 99;
    const orderB = sessionOrder[b.session_name] || 99;
    return orderA - orderB;
  });
  
  filtered.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.session_key;
    opt.textContent = s.session_name;
    select.appendChild(opt);
  });
  
  select.disabled = false;
}

// Event Handlers for selectors
async function handleYearChange(e) {
  state.selectedChampDrivers.clear();
  state.selectedChampConstructors.clear();
  setStatus('Loading events for ' + e.target.value + '...', true);
  try {
    await fetchSessionsForYear(e.target.value);
    if (state.meetings.length > 0) {
      document.getElementById('meeting-select').selectedIndex = 0;
      populateSessionsDropdown(state.meetings[0].meeting_key);
      const sessionKey = document.getElementById('session-select').value;
      if (sessionKey) {
        await loadSessionData(sessionKey);
      }
    } else {
      setStatus('No events found for ' + e.target.value);
    }
  } catch (error) {
    console.error(error);
    setStatus('Failed to load events for ' + e.target.value);
  }
}

async function handleMeetingChange(e) {
  populateSessionsDropdown(e.target.value);
  const sessionKey = document.getElementById('session-select').value;
  if (sessionKey) {
    await loadSessionData(sessionKey);
  }
}

async function handleSessionChange(e) {
  const sessionKey = e.target.value;
  if (sessionKey) {
    await loadSessionData(sessionKey);
  }
}

let activeLoadId = 0;

// Fetch and load all data metrics for selected session
async function loadSessionData(sessionKey) {
  const currentLoadId = ++activeLoadId;
  setStatus('Fetching session details...', true);
  document.getElementById('year-select').disabled = true;
  document.getElementById('meeting-select').disabled = true;
  document.getElementById('session-select').disabled = true;
  
  const sKey = parseInt(sessionKey);
  state.selectedSession = state.sessions.find(s => s.session_key === sKey);
  
  // Reset local state selection
  state.selectedDrivers.clear();
  
  try {
    if (Number.isNaN(sKey)) {
      throw new Error("Invalid session key selected");
    }
    
    // Batch API calls to respect OpenF1's 3 requests/sec rate limit
    const [driversRes, lapsRes] = await Promise.all([
      fetchJSONSafely('drivers', { session_key: sKey }),
      fetchJSONSafely('laps', { session_key: sKey })
    ]);
    
    await sleep(350); // Pause to stay under burst rate limits
    
    let [stintsRes, pitsRes] = await Promise.all([
      fetchJSONSafely('stints', { session_key: sKey }),
      fetchJSONSafely('pit', { session_key: sKey })
    ]);

    // If another session load was triggered while we were fetching, discard this run
    if (currentLoadId !== activeLoadId) {
      return;
    }
    
    // 1. Process Drivers
    // Sort drivers by broadcast name or acronym
    state.drivers = driversRes.sort((a, b) => a.name_acronym.localeCompare(b.name_acronym));
    
    // 2. Process Laps
    // Fill in missing lap durations when sector durations exist (e.g. S1+S2+S3)
    state.laps = lapsRes.map(l => {
      let dur = l.lap_duration ? parseFloat(l.lap_duration) : null;
      if (dur === null && l.duration_sector_1 && l.duration_sector_2 && l.duration_sector_3) {
        dur = parseFloat((l.duration_sector_1 + l.duration_sector_2 + l.duration_sector_3).toFixed(3));
      }
      return {
        ...l,
        lap_duration: dur
      };
    });
    
    // 3. Process Stints
    state.stints = stintsRes;
    
    // 4. Process Pit Stops
    state.pitStops = pitsRes;

    // Clear any stale weather/event state from previous session
    state.weather = [];
    state.raceEvents = [];
    state.eventMarkers = [];
    state.rainStats = null;
    
    // Auto-select top 3 drivers on initial load to make chart interactive right away
    if (state.drivers.length > 0) {
      const defaultAcronyms = ['VER', 'HAM', 'LEC', 'NOR', 'ALO'];
      let selectedCount = 0;
      
      // Try to select drivers matching preferred acronyms first
      state.drivers.forEach(d => {
        if (defaultAcronyms.includes(d.name_acronym) && selectedCount < 4) {
          state.selectedDrivers.add(d.driver_number);
          selectedCount++;
        }
      });
      
      // If we couldn't find any or not enough, select the first 3
      if (state.selectedDrivers.size === 0) {
        state.drivers.slice(0, 3).forEach(d => state.selectedDrivers.add(d.driver_number));
      }
    }
    
    // Populate UI components
    updateDriverListUI();
    calculateAndRenderMetrics();
    renderCharts();
    renderWeatherEventsCard();
    renderSessionStandings();
    renderActiveTabContent();
    
    const meetingName = state.selectedSession.meeting_name || `${state.selectedSession.country_name} GP` || 'Unknown GP';
    setStatus(`Loaded data for ${meetingName} - ${state.selectedSession.session_name}`);
  } catch (error) {
    console.error(error);
    setStatus(`Error: ${error.message || 'Failed to load session data'}`);
  } finally {
    document.getElementById('year-select').disabled = false;
    document.getElementById('meeting-select').disabled = false;
    document.getElementById('session-select').disabled = false;
  }
}

// Render Standings/Driver checkboxes in Sidebar dynamically based on active tab
function updateDriverListUI() {
  const container = document.getElementById('driver-list');
  const titleEl = document.getElementById('sidebar-title');
  const searchInput = document.getElementById('driver-search');
  if (!container) return;

  container.innerHTML = '';
  const searchQuery = (searchInput?.value || '').toLowerCase();
  const year = document.getElementById('year-select')?.value || '2024';

  if (activeTabId === 'panel-drivers-champ') {
    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-trophy"></i> Drivers`;
    if (searchInput) searchInput.placeholder = 'Search championship driver...';

    const driversList = championshipCache[year]?.driversList || [];
    if (driversList.length === 0) {
      container.innerHTML = `<div class="empty-state" style="position:relative; border:none; height:80px;">Loading standings...</div>`;
      return;
    }

    if (state.selectedChampDrivers.size === 0) {
      driversList.slice(0, 6).forEach(d => state.selectedChampDrivers.add(d.acronym));
    }

    const filtered = driversList.filter(d => {
      return d.name.toLowerCase().includes(searchQuery) ||
             d.acronym.toLowerCase().includes(searchQuery) ||
             d.team.toLowerCase().includes(searchQuery);
    });

    filtered.forEach(d => {
      const { number, color } = getDriverDetails(d.acronym, year, d.driver_number, d.colour ? `#${d.colour}` : '#777777');
      const teamColor = color;
      const isChecked = state.selectedChampDrivers.has(d.acronym);

      const item = document.createElement('div');
      item.className = `driver-item ${isChecked ? 'active' : ''}`;
      item.style.setProperty('--team-color', teamColor);

      item.innerHTML = `
        <input type="checkbox" class="driver-checkbox" ${isChecked ? 'checked' : ''} style="--team-color: ${teamColor}">
        <span class="driver-badge" style="--team-color: ${teamColor}; color: ${getContrastColor(teamColor)}">${number}</span>
        <div class="driver-info">
          <span class="driver-name">${d.name}</span>
          <span class="driver-team">${d.team}</span>
        </div>
        <span class="driver-num">${d.points} PTS</span>
      `;

      item.addEventListener('click', (e) => {
        if (e.target.tagName !== 'INPUT') {
          const checkbox = item.querySelector('.driver-checkbox');
          checkbox.checked = !checkbox.checked;
        }

        if (state.selectedChampDrivers.has(d.acronym)) {
          state.selectedChampDrivers.delete(d.acronym);
          item.classList.remove('active');
        } else {
          state.selectedChampDrivers.add(d.acronym);
          item.classList.add('active');
        }

        if (seasonStoryCache[year]) {
          renderSeasonStoryCharts(seasonStoryCache[year]);
        }
      });

      container.appendChild(item);
    });
    return;
  }

  if (activeTabId === 'panel-constructors-champ') {
    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Constructors`;
    if (searchInput) searchInput.placeholder = 'Search constructor team...';

    const constructorsList = championshipCache[year]?.constructorsList || [];
    if (constructorsList.length === 0) {
      container.innerHTML = `<div class="empty-state" style="position:relative; border:none; height:80px;">Loading standings...</div>`;
      return;
    }

    if (state.selectedChampConstructors.size === 0) {
      constructorsList.slice(0, 6).forEach(c => state.selectedChampConstructors.add(c.team));
    }

    const filtered = constructorsList.filter(c => {
      return c.team.toLowerCase().includes(searchQuery);
    });

    filtered.forEach(c => {
      const teamColor = `#${c.colour}`;
      const isChecked = state.selectedChampConstructors.has(c.team);

      const item = document.createElement('div');
      item.className = `driver-item ${isChecked ? 'active' : ''}`;
      item.style.setProperty('--team-color', teamColor);

      item.innerHTML = `
        <input type="checkbox" class="driver-checkbox" ${isChecked ? 'checked' : ''} style="--team-color: ${teamColor}">
        <span class="driver-badge" style="--team-color: ${teamColor}; color: ${getContrastColor(teamColor)}">F1</span>
        <div class="driver-info">
          <span class="driver-name">${c.team}</span>
          <span class="driver-team">${c.wins} Wins</span>
        </div>
        <span class="driver-num">${c.points} PTS</span>
      `;

      item.addEventListener('click', (e) => {
        if (e.target.tagName !== 'INPUT') {
          const checkbox = item.querySelector('.driver-checkbox');
          checkbox.checked = !checkbox.checked;
        }

        if (state.selectedChampConstructors.has(c.team)) {
          state.selectedChampConstructors.delete(c.team);
          item.classList.remove('active');
        } else {
          state.selectedChampConstructors.add(c.team);
          item.classList.add('active');
        }

        if (seasonStoryCache[year]) {
          renderSeasonStoryCharts(seasonStoryCache[year]);
        }
      });

      container.appendChild(item);
    });
    return;
  }

  // Session Analytics tab (default session drivers)
  if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-users"></i> Session Drivers`;
  if (searchInput) searchInput.placeholder = 'Search driver or team...';

  const filteredDrivers = state.drivers.filter(d => {
    const fullName = d.full_name ? d.full_name.toLowerCase() : '';
    const teamName = d.team_name ? d.team_name.toLowerCase() : '';
    const friendlyTeam = getFriendlyTeamName(d.team_name).toLowerCase();
    const acronym = d.name_acronym ? d.name_acronym.toLowerCase() : '';
    return fullName.includes(searchQuery) || teamName.includes(searchQuery) || friendlyTeam.includes(searchQuery) || acronym.includes(searchQuery);
  });

  if (filteredDrivers.length === 0) {
    container.innerHTML = `<div class="empty-state" style="position:relative; border:none; height:80px;">No drivers found</div>`;
    return;
  }

  filteredDrivers.forEach(d => {
    const { number, color } = getDriverDetails(d.name_acronym, year, d.driver_number, d.team_colour ? `#${d.team_colour}` : '#ffffff');
    const teamColor = color;
    const isChecked = state.selectedDrivers.has(d.driver_number);
    const friendlyTeam = getFriendlyTeamName(d.team_name);

    const item = document.createElement('div');
    item.className = `driver-item ${isChecked ? 'active' : ''}`;
    item.style.setProperty('--team-color', teamColor);

    item.innerHTML = `
      <input type="checkbox" class="driver-checkbox" ${isChecked ? 'checked' : ''} style="--team-color: ${teamColor}">
      <span class="driver-badge" style="--team-color: ${teamColor}; color: ${getContrastColor(teamColor)}">${number}</span>
      <div class="driver-info">
        <span class="driver-name">${d.full_name || d.broadcast_name}</span>
        <span class="driver-team">${friendlyTeam}</span>
      </div>
      <span class="driver-num">${number}</span>
    `;

    item.addEventListener('click', (e) => {
      if (e.target.tagName !== 'INPUT') {
        const checkbox = item.querySelector('.driver-checkbox');
        checkbox.checked = !checkbox.checked;
      }

      if (state.selectedDrivers.has(d.driver_number)) {
        state.selectedDrivers.delete(d.driver_number);
        item.classList.remove('active');
      } else {
        state.selectedDrivers.add(d.driver_number);
        item.classList.add('active');
      }

      renderCharts();
    });

    container.appendChild(item);
  });
}

function handleDriverSearch() {
  updateDriverListUI();
}

function handleToggleOutliers(e) {
  state.capOutliers = !state.capOutliers;
  e.target.classList.toggle('btn-active', state.capOutliers);
  renderCharts();
}

// Check contrast for text visibility on team color background
function getContrastColor(hexcolor) {
  // If hex is invalid, default to black text
  if (!hexcolor || hexcolor.length < 6) return '#000000';
  const cleanHex = hexcolor.replace('#', '');
  const r = parseInt(cleanHex.substr(0, 2), 16);
  const g = parseInt(cleanHex.substr(2, 2), 16);
  const b = parseInt(cleanHex.substr(4, 2), 16);
  const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
  return (yiq >= 128) ? '#000000' : '#ffffff';
}

// Calculate Summary statistics
function calculateAndRenderMetrics() {
  // 1. Fastest Lap
  const validLaps = state.laps.filter(l => l.lap_duration && l.lap_duration > 30); // ignore super short bugged laps
  if (validLaps.length > 0) {
    const fastestLapObj = validLaps.reduce((prev, curr) => (prev.lap_duration < curr.lap_duration) ? prev : curr);
    const driver = state.drivers.find(d => d.driver_number === fastestLapObj.driver_number);
    const driverName = driver ? driver.name_acronym : `#${fastestLapObj.driver_number}`;
    
    document.getElementById('val-fastest-lap').textContent = formatLapTime(fastestLapObj.lap_duration);
    document.getElementById('sub-fastest-lap').textContent = `Driver: ${driverName} (Lap ${fastestLapObj.lap_number})`;
  } else {
    document.getElementById('val-fastest-lap').textContent = '--:--.---';
    document.getElementById('sub-fastest-lap').textContent = 'Driver: --';
  }
  
  // 2. Average Lap Time
  if (validLaps.length > 0) {
    const sum = validLaps.reduce((acc, curr) => acc + curr.lap_duration, 0);
    const avg = sum / validLaps.length;
    document.getElementById('val-avg-lap').textContent = formatLapTime(avg);
    document.getElementById('sub-avg-lap').textContent = `Across ${validLaps.length} valid laps`;
  } else {
    document.getElementById('val-avg-lap').textContent = '--:--.---';
    document.getElementById('sub-avg-lap').textContent = 'Session average';
  }
  
  // 3. Stints counts
  const compounds = new Set(state.stints.map(s => s.compound).filter(Boolean));
  document.getElementById('val-total-stints').textContent = state.stints.length.toString();
  document.getElementById('sub-total-stints').textContent = `${compounds.size} compounds used: ${Array.from(compounds).join(', ')}`;
  
  // 4. Pit stops count
  document.getElementById('val-total-pits').textContent = state.pitStops.length.toString();
  document.getElementById('sub-total-pits').textContent = `Pit stops recorded in session`;
}

/* =========================================
   WEATHER & RACE EVENTS PROCESSING
========================================= */

// Race control categories → display config
const EVENT_DISPLAY = {
  'GREEN FLAG':           { icon: '🟢', label: 'Green Flag',       color: '#22c55e' },
  'YELLOW FLAG':          { icon: '🟡', label: 'Yellow Flag',      color: '#eab308' },
  'DOUBLE YELLOW FLAG':   { icon: '🟡🟡', label: 'Double Yellow',  color: '#eab308' },
  'RED FLAG':             { icon: '🔴', label: 'Red Flag',         color: '#ef4444' },
  'SAFETY CAR':           { icon: '🚗', label: 'Safety Car',       color: '#f97316' },
  'VIRTUAL SAFETY CAR':   { icon: '🟠', label: 'VSC',             color: '#fb923c' },
  'VIRTUAL SAFETY CAR ENDING': { icon: '🟠', label: 'VSC End',    color: '#fb923c' },
  'SAFETY CAR ENDING':    { icon: '🚗', label: 'SC End',           color: '#f97316' },
  'CHEQUERED FLAG':       { icon: '🏁', label: 'Chequered',        color: '#f3f4f6' },
  'RETIREMENT':           { icon: '💀', label: 'Retirement',       color: '#6b7280' },
  'PENALTY':              { icon: '⚠️', label: 'Penalty',          color: '#a855f7' },
  'TRACK LIMITS':         { icon: '⚠️', label: 'Track Limits',     color: '#a855f7' },
  'MECHANICAL':           { icon: '🔧', label: 'Mechanical',       color: '#6b7280' },
  'DRS ENABLED':          { icon: '↗', label: 'DRS On',           color: '#38bdf8' },
  'DRS DISABLED':         { icon: '↘', label: 'DRS Off',          color: '#94a3b8' },
};

const RAIN_INTENSITY_CONFIG = [
  { min: 0,    max: 0,    label: 'Dry',      color: 'rgba(100,116,139,0.0)',  textColor: '#94a3b8' },
  { min: 0.1,  max: 1,    label: 'Light Rain',  color: 'rgba(147,197,253,0.18)', textColor: '#93c5fd' },
  { min: 1,    max: 2,    label: 'Moderate Rain',color: 'rgba(96,165,250,0.30)', textColor: '#60a5fa' },
  { min: 2,    max: 99,   label: 'Heavy Rain',  color: 'rgba(37,99,235,0.42)',  textColor: '#3b82f6' },
];

/**
 * Convert a UTC timestamp string to the nearest lap number using laps date_start field.
 * Returns null if conversion is not possible.
 */
function timestampToLap(timestamp, laps) {
  if (!timestamp || !laps || laps.length === 0) return null;
  const ts = new Date(timestamp).getTime();
  if (isNaN(ts)) return null;
  // Build a sorted list of [lap_number, lap_start_ms]
  const lapStarts = laps
    .filter(l => l.date_start)
    .map(l => ({ lap: l.lap_number, t: new Date(l.date_start).getTime() }))
    .sort((a, b) => a.t - b.t);
  if (lapStarts.length === 0) return null;
  // Find the lap whose start is closest but before the event
  let best = lapStarts[0].lap;
  for (const ls of lapStarts) {
    if (ls.t <= ts) best = ls.lap;
    else break;
  }
  return best;
}

/**
 * Build an array of event markers from race control messages.
 * Each entry: { lap, type, icon, label, color, message }
 */
function buildEventMarkers(raceEvents, laps) {
  if (!raceEvents || raceEvents.length === 0) return [];
  const markers = [];
  raceEvents.forEach(evt => {
    const msgRaw = (evt.message || evt.flag || evt.category || '').toUpperCase().trim();
    // Match to a known category
    let matchedKey = null;
    for (const key of Object.keys(EVENT_DISPLAY)) {
      if (msgRaw.includes(key)) { matchedKey = key; break; }
    }
    // Also check category field explicitly
    if (!matchedKey) {
      const cat = (evt.category || '').toUpperCase().trim();
      for (const key of Object.keys(EVENT_DISPLAY)) {
        if (cat.includes(key)) { matchedKey = key; break; }
      }
    }
    if (!matchedKey) return; // skip unknown
    const cfg = EVENT_DISPLAY[matchedKey];
    // Lap number: use lap_number field directly if present, else derive from date
    let lapNum = evt.lap_number || null;
    if (!lapNum && evt.date) lapNum = timestampToLap(evt.date, laps);
    if (!lapNum) return;
    markers.push({
      lap: lapNum,
      type: matchedKey,
      icon: cfg.icon,
      label: cfg.label,
      color: cfg.color,
      message: evt.message || matchedKey
    });
  });
  return markers;
}

/**
 * Parse weather readings into rain segments.
 * Returns array of { startLap, endLap, maxIntensity, avgIntensity }
 */
function parseRainSegments(weatherArr, laps) {
  if (!weatherArr || weatherArr.length === 0) return [];
  // Sort by date
  const sorted = [...weatherArr].sort((a, b) => new Date(a.date) - new Date(b.date));
  const segments = [];
  let currentSeg = null;

  sorted.forEach(entry => {
    const intensity = parseFloat(entry.rainfall) || 0; // openf1 uses `rainfall` (mm)
    const lap = timestampToLap(entry.date, laps);
    if (!lap) return;
    if (intensity > 0) {
      if (!currentSeg) {
        currentSeg = { startLap: lap, endLap: lap, maxIntensity: intensity, sum: intensity, count: 1 };
      } else {
        currentSeg.endLap = lap;
        currentSeg.maxIntensity = Math.max(currentSeg.maxIntensity, intensity);
        currentSeg.sum += intensity;
        currentSeg.count++;
      }
    } else {
      if (currentSeg) {
        currentSeg.avgIntensity = currentSeg.sum / currentSeg.count;
        segments.push(currentSeg);
        currentSeg = null;
      }
    }
  });
  if (currentSeg) {
    currentSeg.avgIntensity = currentSeg.sum / currentSeg.count;
    segments.push(currentSeg);
  }
  return segments;
}

/**
 * Build a per-lap rainfall map: lap# → rainfall (mm), averaged across weather readings in that lap.
 */
function buildLapRainfallMap(weatherArr, laps) {
  const lapMap = {}; // lap# → {sum, count}
  if (!weatherArr || weatherArr.length === 0) return lapMap;
  weatherArr.forEach(entry => {
    const intensity = parseFloat(entry.rainfall) || 0;
    const lap = timestampToLap(entry.date, laps);
    if (!lap) return;
    if (!lapMap[lap]) lapMap[lap] = { sum: 0, count: 0 };
    lapMap[lap].sum += intensity;
    lapMap[lap].count++;
  });
  // Convert to averages
  const result = {};
  Object.entries(lapMap).forEach(([lap, { sum, count }]) => {
    result[parseInt(lap)] = sum / count;
  });
  return result;
}

/**
 * Compute tire-switch statistics around rain periods.
 */
function computeRainStats(weatherArr, laps, stints, drivers) {
  if (!weatherArr || weatherArr.length === 0) return null;
  const totalDrivers = drivers.length;
  if (totalDrivers === 0) return null;

  const lapRainfall = buildLapRainfallMap(weatherArr, laps);
  const rainLaps = Object.entries(lapRainfall)
    .filter(([, mm]) => mm > 0)
    .map(([lap]) => parseInt(lap))
    .sort((a, b) => a - b);

  const raceStartedWet = rainLaps.length > 0 && rainLaps[0] <= 2;
  let startWetPercent = null;
  if (raceStartedWet) {
    // Count drivers who started on WET or INTERMEDIATE
    const wetStarters = drivers.filter(d => {
      const firstStint = stints
        .filter(s => s.driver_number === d.driver_number)
        .sort((a, b) => a.stint_number - b.stint_number)[0];
      const comp = (firstStint?.compound || '').toUpperCase();
      return comp === 'WET' || comp === 'INTERMEDIATE';
    });
    startWetPercent = totalDrivers > 0 ? Math.round((wetStarters.length / totalDrivers) * 100) : 0;
  }

  // Find rain start/stop transition laps
  const rainStartLaps = [];
  const rainEndLaps = [];
  let wasRaining = false;
  const maxLap = laps.length > 0 ? Math.max(...laps.map(l => l.lap_number || 0)) : 0;
  for (let lap = 1; lap <= maxLap; lap++) {
    const isRaining = (lapRainfall[lap] || 0) > 0;
    if (isRaining && !wasRaining) rainStartLaps.push(lap);
    if (!isRaining && wasRaining) rainEndLaps.push(lap);
    wasRaining = isRaining;
  }

  // For each transition, count drivers who switched compound within 5 laps
  function driversWhoSwitchedNearLap(transitionLap, windowSize = 5) {
    return drivers.filter(d => {
      const driverStints = stints
        .filter(s => s.driver_number === d.driver_number)
        .sort((a, b) => a.stint_number - b.stint_number);
      return driverStints.some((stint, idx) => {
        if (idx === 0) return false;
        const prev = driverStints[idx - 1];
        const compChanged = (stint.compound || '').toUpperCase() !== (prev.compound || '').toUpperCase();
        if (!compChanged) return false;
        const switchLap = stint.lap_start || 1;
        return switchLap >= transitionLap && switchLap <= transitionLap + windowSize;
      });
    }).length;
  }

  const rainStartStats = rainStartLaps.map(lap => ({
    lap,
    switched: driversWhoSwitchedNearLap(lap),
    pct: totalDrivers > 0 ? Math.round((driversWhoSwitchedNearLap(lap) / totalDrivers) * 100) : 0
  }));

  const rainEndStats = rainEndLaps.map(lap => ({
    lap,
    switched: driversWhoSwitchedNearLap(lap),
    pct: totalDrivers > 0 ? Math.round((driversWhoSwitchedNearLap(lap) / totalDrivers) * 100) : 0
  }));

  // Overall rainfall summary
  const totalRainLaps = rainLaps.length;
  const maxRainfall = Math.max(0, ...Object.values(lapRainfall));
  const avgRainfallWhenWet = totalRainLaps > 0
    ? rainLaps.reduce((s, l) => s + (lapRainfall[l] || 0), 0) / totalRainLaps
    : 0;

  return {
    raceStartedWet,
    startWetPercent,
    rainStartStats,
    rainEndStats,
    lapRainfall,
    totalRainLaps,
    maxRainfall,
    avgRainfallWhenWet
  };
}

/**
 * Render the Weather & Events info card below the charts.
 */
function renderWeatherEventsCard() {
  const card = document.getElementById('weather-events-card');
  if (!card) return;

  const isRace = state.selectedSession?.session_name === 'Race';
  const isSprint = state.selectedSession?.session_name === 'Sprint';
  const isRaceSession = isRace || isSprint;

  // --- Weather Section ---
  const stats = state.rainStats;
  let weatherHTML = '';
  if (!stats || (state.weather || []).length === 0) {
    weatherHTML = `<div class="we-no-data"><i class="fa-solid fa-cloud-sun"></i> No weather data available for this session.</div>`;
  } else {
    const { raceStartedWet, startWetPercent, rainStartStats, rainEndStats, totalRainLaps, maxRainfall } = stats;

    // Rain status badge
    const anyRain = totalRainLaps > 0;
    const rainBadge = anyRain
      ? `<span class="we-badge we-badge-rain">🌧️ Wet Session</span>`
      : `<span class="we-badge we-badge-dry">☀️ Dry Session</span>`;

    let rainfallDetail = '';
    if (anyRain) {
      rainfallDetail = `
        <div class="we-stat-row">
          <span class="we-stat-label">Rain Laps</span>
          <span class="we-stat-value">${totalRainLaps} lap${totalRainLaps !== 1 ? 's' : ''}</span>
        </div>
        <div class="we-stat-row">
          <span class="we-stat-label">Peak Rainfall</span>
          <span class="we-stat-value">${maxRainfall.toFixed(1)} mm/h</span>
        </div>`;

      if (raceStartedWet && startWetPercent !== null) {
        rainfallDetail += `
        <div class="we-stat-row">
          <span class="we-stat-label">Started on Wet/Inter</span>
          <span class="we-stat-value we-pct">${startWetPercent}% of drivers</span>
        </div>`;
      }

      if (isRaceSession) {
        rainStartStats.forEach(r => {
          rainfallDetail += `
        <div class="we-stat-row">
          <span class="we-stat-label">Tire switches ≤5 laps after rain <span class="we-lap-badge">Lap ${r.lap}</span></span>
          <span class="we-stat-value we-pct">${r.pct}% (${r.switched}/${state.drivers.length})</span>
        </div>`;
        });
        rainEndStats.forEach(r => {
          rainfallDetail += `
        <div class="we-stat-row">
          <span class="we-stat-label">Tire switches ≤5 laps after rain stopped <span class="we-lap-badge">Lap ${r.lap}</span></span>
          <span class="we-stat-value we-pct">${r.pct}% (${r.switched}/${state.drivers.length})</span>
        </div>`;
        });
      }
    }

    weatherHTML = `
      <div class="we-section">
        <div class="we-section-header">${rainBadge}</div>
        <div class="we-stats-grid">${rainfallDetail || '<div class="we-no-data">Dry throughout — no rain recorded.</div>'}</div>
      </div>`;
  }

  // --- Events Section ---
  const markers = state.eventMarkers || [];
  let eventsHTML = '';
  if (markers.length === 0) {
    eventsHTML = `<div class="we-no-data"><i class="fa-solid fa-circle-info"></i> No race control events recorded.</div>`;
  } else {
    // Group by type, deduplicate nearby laps (same type within 2 laps), show timeline
    const grouped = {};
    markers.forEach(m => {
      if (!grouped[m.type]) grouped[m.type] = [];
      grouped[m.type].push(m.lap);
    });

    const rows = Object.entries(grouped).map(([type, lapList]) => {
      const cfg = EVENT_DISPLAY[type] || { icon: '❓', label: type, color: '#6b7280' };
      const lapBadges = [...new Set(lapList)].sort((a,b) => a-b)
        .map(l => `<span class="we-lap-badge" style="background:${cfg.color}22;color:${cfg.color};border-color:${cfg.color}44">Lap ${l}</span>`)
        .join(' ');
      return `<div class="we-event-row">
        <span class="we-event-icon">${cfg.icon}</span>
        <span class="we-event-label">${cfg.label}</span>
        <span class="we-event-laps">${lapBadges}</span>
      </div>`;
    });
    eventsHTML = `<div class="we-events-list">${rows.join('')}</div>`;
  }

  card.innerHTML = `
    <div class="we-two-col">
      <div class="we-col">
        <div class="we-col-title"><i class="fa-solid fa-cloud-rain"></i> Weather</div>
        ${weatherHTML}
      </div>
      <div class="we-col">
        <div class="we-col-title"><i class="fa-solid fa-flag"></i> Race Control Events</div>
        ${eventsHTML}
      </div>
    </div>`;
}

// Master Render Charts function
function renderCharts() {
  renderPaceChart();
  renderStintsChart();
}

// 1. Render Pace Comparison (Line Chart)
function renderPaceChart() {
  const ctx = document.getElementById('paceChart').getContext('2d');
  const emptyState = document.getElementById('pace-empty-state');
  
  if (state.selectedDrivers.size === 0) {
    if (state.charts.pace) {
      state.charts.pace.destroy();
      state.charts.pace = null;
    }
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');
  
  // Build chart datasets
  const datasets = [];
  let maxLap = 0;
  
  // Group laps by driver number
  const lapsByDriver = {};
  state.selectedDrivers.forEach(driverNum => {
    lapsByDriver[driverNum] = state.laps
      .filter(l => l.driver_number === driverNum)
      .sort((a, b) => a.lap_number - b.lap_number);
      
    if (lapsByDriver[driverNum].length > 0) {
      const driverMaxLap = lapsByDriver[driverNum][lapsByDriver[driverNum].length - 1].lap_number;
      if (driverMaxLap > maxLap) maxLap = driverMaxLap;
    }
  });
  
  // Create labels: Laps 1 to maxLap
  const labels = Array.from({ length: maxLap }, (_, i) => i + 1);
  
  const year = document.getElementById('year-select')?.value || '2024';
  
  state.selectedDrivers.forEach(driverNum => {
    const driver = state.drivers.find(d => d.driver_number === driverNum);
    if (!driver) return;
    
    const driverLaps = lapsByDriver[driverNum];
    const { color } = getDriverDetails(driver.name_acronym, year, driver.driver_number, driver.team_colour ? `#${driver.team_colour}` : '#999999');
    const teamColor = color;
    
    // Calculate IQR & threshold for outlier capping (pit stops / safety cars)
    // Exclude out-laps, pit-in laps, and sub-30s glitches
    const times = driverLaps.map(l => l.lap_duration).filter(t => t !== null && t > 30);
    times.sort((a, b) => a - b);
    let outlierThreshold = Infinity;
    if (times.length > 0) {
      const q1 = times[Math.floor(times.length * 0.25)];
      const med = times[Math.floor(times.length * 0.5)];
      const q3 = times[Math.floor(times.length * 0.75)];
      const iqr = q3 - q1;
      // Industry-standard telemetry outlier fence: Q3 + 1.5*IQR or median * 1.15, whichever is higher
      // to accommodate natural tire wear progression without chopping legitimate racing laps
      outlierThreshold = Math.max(q3 + 1.5 * (iqr || (med * 0.05)), med * 1.15);
    }
    
    // Map data points
    const dataPoints = labels.map(lapNum => {
      const lap = driverLaps.find(l => l.lap_number === lapNum);
      if (!lap || lap.lap_duration === null) return null;
      
      const duration = lap.lap_duration;
      // Cap outliers if active: pit stops, SC periods, or slow in-laps
      // Lap 1 is a standing start lap; don't filter Lap 1 unless it is extreme (e.g. crash/pit)
      if (state.capOutliers) {
        if (lapNum === 1) {
          const med = times.length > 0 ? times[Math.floor(times.length * 0.5)] : 90;
          if (duration > med * 1.40) return null; // Only drop lap 1 if catastrophic incident occurred
        } else if (duration > outlierThreshold) {
          return null;
        }
      }
      return duration;
    });
    
    datasets.push({
      label: driver.name_acronym,
      data: dataPoints,
      borderColor: teamColor,
      backgroundColor: teamColor + '10', // add transparency
      borderWidth: 2,
      tension: 0.1,
      spanGaps: true, // skip missing data points smoothly
      pointRadius: 1,
      pointHoverRadius: 5
    });
  });
  
  if (state.charts.pace) {
    state.charts.pace.destroy();
  }

  // --- Custom inline plugin: draws rain bands + event markers on the pace chart ---
  const weatherEventsPlugin = {
    id: 'weatherEventsOverlay',
    beforeDraw(chart) {
      const { ctx: c, chartArea, scales } = chart;
      if (!chartArea) return;
      const xScale = scales.x;
      const { top, bottom } = chartArea;
      const chartHeight = bottom - top;

      // 1. Rain bands (behind everything)
      if (state.showWeatherOverlay && state.rainStats) {
        const lapRainfall = state.rainStats.lapRainfall || {};
        const maxLap = labels.length;
        for (let lap = 1; lap <= maxLap; lap++) {
          const mm = lapRainfall[lap] || 0;
          if (mm <= 0) continue;
          // Map intensity → colour
          let bandColor = 'rgba(147,197,253,0.18)';
          if (mm > 5) bandColor = 'rgba(37,99,235,0.42)';
          else if (mm > 2) bandColor = 'rgba(96,165,250,0.30)';
          // X pixel positions: each lap occupies one label slot
          const lapIdx = lap - 1; // 0-indexed
          const x0 = xScale.getPixelForValue(lapIdx) - (xScale.getPixelForValue(1) - xScale.getPixelForValue(0)) / 2;
          const x1 = xScale.getPixelForValue(lapIdx) + (xScale.getPixelForValue(1) - xScale.getPixelForValue(0)) / 2;
          c.save();
          c.fillStyle = bandColor;
          c.fillRect(x0, top, x1 - x0, chartHeight);
          c.restore();
        }
      }

      // 2. Event marker lines + icons (bottom of chart area)
      if (state.showEventMarkers && state.eventMarkers && state.eventMarkers.length > 0) {
        const iconY = bottom - 6;
        const markerH = 12;
        // Group markers by lap so icons don't overlap
        const byLap = {};
        state.eventMarkers.forEach(m => {
          if (!byLap[m.lap]) byLap[m.lap] = [];
          byLap[m.lap].push(m);
        });
        Object.entries(byLap).forEach(([lapStr, evts]) => {
          const lap = parseInt(lapStr);
          const lapIdx = lap - 1;
          if (lapIdx < 0 || lapIdx >= labels.length) return;
          const x = xScale.getPixelForValue(lapIdx);
          c.save();
          // Draw a thin vertical line
          const lineColor = evts[0].color || '#f97316';
          c.strokeStyle = lineColor;
          c.lineWidth = 1.5;
          c.setLineDash([3, 3]);
          c.beginPath();
          c.moveTo(x, top);
          c.lineTo(x, bottom - markerH - 2);
          c.stroke();
          c.setLineDash([]);
          // Draw icon text at bottom
          c.font = '11px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'bottom';
          // Stack multiple icons side by side
          evts.forEach((evt, i) => {
            c.fillText(evt.icon, x + (i - (evts.length - 1) / 2) * 14, iconY);
          });
          c.restore();
        });
      }
    }
  };

  state.charts.pace = new Chart(ctx, {
    type: 'line',
    plugins: [weatherEventsPlugin],
    data: {
      labels: labels,
      datasets: datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      layout: {
        padding: { bottom: 18 } // Extra space for event icons at the bottom
      },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            color: '#9ca3af',
            font: { family: 'Inter', size: 11, weight: 600 }
          }
        },
        tooltip: {
          backgroundColor: '#181c29',
          titleColor: '#e10600',
          bodyColor: '#f3f4f6',
          borderColor: 'rgba(255,255,255,0.08)',
          borderWidth: 1,
          padding: 10,
          titleFont: { family: 'Outfit', weight: 'bold' },
          bodyFont: { family: 'Inter' },
          callbacks: {
            label: function(context) {
              let label = context.dataset.label || '';
              if (label) label += ': ';
              if (context.parsed.y !== null) {
                label += formatLapTime(context.parsed.y);
              }
              return label;
            },
            afterBody: function(contexts) {
              if (!contexts || contexts.length === 0) return [];
              const lapIdx = contexts[0].dataIndex;
              const lap = lapIdx + 1;
              const lines = [];
              // Add rainfall info
              if (state.showWeatherOverlay && state.rainStats) {
                const mm = (state.rainStats.lapRainfall || {})[lap] || 0;
                if (mm > 0) {
                  const label = mm > 5 ? '🌧️ Heavy Rain' : mm > 2 ? '🌧️ Moderate Rain' : '🌦️ Light Rain';
                  lines.push(`${label} (${mm.toFixed(1)} mm/h)`);
                }
              }
              // Add event markers
              if (state.showEventMarkers && state.eventMarkers) {
                const evts = state.eventMarkers.filter(m => m.lap === lap);
                evts.forEach(e => lines.push(`${e.icon} ${e.label}`));
              }
              return lines;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.03)' },
          ticks: { color: '#9ca3af', font: { family: 'Inter' } },
          title: { display: true, text: 'Lap Number', color: '#6b7280', font: { family: 'Inter', weight: 600 } }
        },
        y: {
          grid: { color: 'rgba(255, 255, 255, 0.03)' },
          ticks: {
            color: '#9ca3af',
            font: { family: 'Inter' },
            callback: function(value) {
              return formatLapTime(value).substring(0, 7);
            }
          },
          title: { display: true, text: 'Lap Time', color: '#6b7280', font: { family: 'Inter', weight: 600 } }
        }
      }
    }
  });
}

// // 2. Render Stints & Strategy Timeline (Continuous Stacked Bar Chart)
function renderStintsChart() {
  const ctx = document.getElementById('stintsChart').getContext('2d');
  const emptyState = document.getElementById('stints-empty-state');
  
  if (state.selectedDrivers.size === 0) {
    if (state.charts.stints) {
      state.charts.stints.destroy();
      state.charts.stints = null;
    }
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');
  
  const year = document.getElementById('year-select')?.value || '2024';

  // Find selected drivers ordered in same order as sidebar
  const selectedDriverList = state.drivers.filter(d => state.selectedDrivers.has(d.driver_number));
  
  // Generate dynamic labels containing both the driver number and acronym
  const driverLabels = selectedDriverList.map(d => {
    const { number } = getDriverDetails(d.name_acronym, year, d.driver_number);
    return number ? `#${number} ${d.name_acronym}` : d.name_acronym;
  });
  
  // We represent stints by compounds: SOFT, MEDIUM, HARD, INTERMEDIATE, WET
  const compoundsList = ['SOFT', 'MEDIUM', 'HARD', 'INTERMEDIATE', 'WET'];
  
  // Restructure datasets format using floating bar data format: { x: [start, end], y: 'Label' }
  const formattedDatasets = compoundsList.map(comp => {
    const dataPoints = [];
    
    selectedDriverList.forEach(driver => {
      const { number } = getDriverDetails(driver.name_acronym, year, driver.driver_number);
      const label = number ? `#${number} ${driver.name_acronym}` : driver.name_acronym;

      // Sort ALL driver stints first to know correct sequence indices, and consolidate
      // identical compounds if consecutive without an actual pit stop or change
      const rawStints = state.stints
        .filter(s => s.driver_number === driver.driver_number)
        .sort((a, b) => a.stint_number - b.stint_number);

      const driverPits = (state.pitStops || []).filter(p => p.driver_number === driver.driver_number);

      // Merge back-to-back same-compound stints if no pit stop occurred between them
      const driverStints = [];
      rawStints.forEach(stint => {
        if (driverStints.length === 0) {
          driverStints.push({ ...stint });
        } else {
          const prev = driverStints[driverStints.length - 1];
          const sameComp = (prev.compound || '').toUpperCase() === (stint.compound || '').toUpperCase();
          const hasPit = driverPits.some(p => p.lap_number >= prev.lap_start && p.lap_number <= (stint.lap_start || stint.lap_end));
          
          if (sameComp && !hasPit) {
            // Merge into single continuous stint
            prev.lap_end = Math.max(prev.lap_end || 0, stint.lap_end || 0);
          } else {
            driverStints.push({ ...stint });
          }
        }
      });
        
      driverStints.forEach((stint, idx) => {
        if ((stint.compound || 'UNKNOWN').toUpperCase() !== comp) return;
        
        const start = stint.lap_start || 1;
        let end;
        if (idx < driverStints.length - 1) {
          // Connect this stint's end directly to the start of the next stint so bars touch
          end = driverStints[idx + 1].lap_start || stint.lap_end || start;
        } else {
          // Last stint of the session
          end = stint.lap_end;
          if (!end) {
            const maxDriverLapObj = state.laps
              .filter(l => l.driver_number === driver.driver_number)
              .reduce((max, curr) => (curr.lap_number > max ? curr.lap_number : max), 1);
            end = maxDriverLapObj;
          }
        }
        
        dataPoints.push({
          x: [start, end],
          y: label
        });
      });
    });
    
    return {
      label: comp.charAt(0) + comp.slice(1).toLowerCase(),
      data: dataPoints,
      backgroundColor: COMPOUND_COLORS[comp] || COMPOUND_COLORS['UNKNOWN'],
      barPercentage: 0.85, // Makes the bar nice and thick
      borderRadius: 4,
      borderSkipped: false
    };
  });
  
  // Filter out datasets that don't have any stints recorded to keep legend clean
  const activeDatasets = formattedDatasets.filter(ds => ds.data.length > 0);
  
  if (state.charts.stints) {
    state.charts.stints.destroy();
  }
  
  state.charts.stints = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: driverLabels,
      datasets: activeDatasets
    },
    options: {
      indexAxis: 'y', // Makes the bar chart horizontal
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: false // We use our own customized HTML legend
        },
        tooltip: {
          backgroundColor: '#181c29',
          titleColor: '#e10600',
          bodyColor: '#f3f4f6',
          borderColor: 'rgba(255,255,255,0.08)',
          borderWidth: 1,
          padding: 10,
          titleFont: { family: 'Outfit', weight: 'bold' },
          bodyFont: { family: 'Inter' },
          callbacks: {
            title: function(context) {
              return `Driver: ${context[0].label}`;
            },
            label: function(context) {
              const bounds = context.raw.x;
              const compound = context.dataset.label;
              const lapsNum = Math.max(1, bounds[1] - bounds[0]);
              return `${compound} Stint: Laps ${bounds[0]} - ${bounds[1]} (~${lapsNum} laps)`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.03)' },
          ticks: { color: '#9ca3af', font: { family: 'Inter' } },
          title: { display: true, text: 'Lap Number', color: '#6b7280', font: { family: 'Inter', weight: 600 } },
          suggestedMin: 1,
          stacked: false // Value axis should NOT be stacked for absolute bounds
        },
        y: {
          grid: { display: false },
          ticks: { color: '#f3f4f6', font: { family: 'Outfit', weight: 700 } },
          stacked: true // Category axis MUST be stacked to place all stints on the same line
        }
      }
    }
  });
}

/* =========================================
   TAB NAVIGATION & CONTROLLERS
========================================= */
let activeTabId = 'panel-analytics';

function setupTabListeners() {
  const tabBtns = document.querySelectorAll('.nav-tab');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-tab');
      switchTab(targetId);
    });
  });
}

function switchTab(targetId) {
  activeTabId = targetId;
  const tabBtns = document.querySelectorAll('.nav-tab');
  const panels = document.querySelectorAll('.tab-panel');
  
  tabBtns.forEach(btn => {
    if (btn.getAttribute('data-tab') === targetId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  
  panels.forEach(panel => {
    if (panel.id === targetId) {
      panel.classList.remove('hidden');
    } else {
      panel.classList.add('hidden');
    }
  });
  
  renderActiveTabContent();
}

function renderActiveTabContent() {
  updateDriverListUI();
  if (activeTabId === 'panel-drivers-champ' || activeTabId === 'panel-constructors-champ') {
    renderChampionshipStandings();
  } else if (activeTabId === 'panel-lap-analytics') {
    initLapAnalyticsUI();
  }
}

/* =========================================
   SESSION STANDINGS & RESULTS LEADERBOARD
========================================= */
async function renderSessionStandings() {
  const tbody = document.getElementById('session-standings-body');
  if (!state.selectedSession) {
    tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">No session selected</td></tr>';
    return;
  }

  tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">Loading session standings & classification...</td></tr>';

  const sKey = state.selectedSession.session_key;
  const isRace = state.selectedSession.session_name === 'Race';
  const isSprint = state.selectedSession.session_name === 'Sprint';
  const isPractice = (state.selectedSession.session_name || '').toLowerCase().includes('practice');
  const now = new Date();
  const isFinished = new Date(state.selectedSession.date_end) < now;

  // Fetch position & interval data safely
  const [positionsRes, intervalsRes] = await Promise.all([
    fetchJSONSafely('position', { session_key: sKey }),
    fetchJSONSafely('intervals', { session_key: sKey })
  ]);

  // Find overall fastest lap in session for purple highlight & extra point
  let overallFastestLap = Infinity;
  let overallFastestDriver = null;
  state.laps.forEach(l => {
    if (l.lap_duration && l.lap_duration > 30 && l.lap_duration < overallFastestLap) {
      overallFastestLap = l.lap_duration;
      overallFastestDriver = l.driver_number;
    }
  });

  // Calculate stats per driver
  const driverStats = state.drivers.map(d => {
    // True Laps count
    const allDLaps = state.laps.filter(l => l.driver_number === d.driver_number);
    const lapsCount = allDLaps.length > 0 ? Math.max(...allDLaps.map(l => l.lap_number || 0)) : 0;
    
    // Best Lap
    const validLaps = allDLaps.filter(l => l.lap_duration && l.lap_duration > 30);
    let bestLap = null;
    if (validLaps.length > 0) {
      bestLap = validLaps.reduce((min, curr) => (curr.lap_duration < min ? curr.lap_duration : min), Infinity);
    }

    // Find latest position
    // For Practice sessions, rank strictly by best lap time rather than queue position
    let pos = 99;
    if (isPractice) {
      pos = bestLap ? bestLap : 999;
    } else {
      const dPositions = positionsRes.filter(p => p.driver_number === d.driver_number);
      if (dPositions.length > 0) {
        dPositions.sort((a, b) => new Date(b.date) - new Date(a.date));
        pos = dPositions[0].position;
      } else {
        // Fallback ranking by best lap time
        pos = bestLap ? bestLap : 999;
      }
    }

    // Find latest interval/gap
    // For Practice sessions, intervals endpoint is often empty or unavailable, so we compute gap to fastest lap
    let gapText = '--';
    if (isPractice) {
      if (bestLap && overallFastestLap && overallFastestLap !== Infinity) {
        const diff = bestLap - overallFastestLap;
        if (diff <= 0.0001) {
          gapText = 'LEADER';
        } else {
          gapText = `+${diff.toFixed(3)}s`;
        }
      }
    } else {
      const dIntervals = intervalsRes.filter(i => i.driver_number === d.driver_number);
      if (dIntervals.length > 0) {
        dIntervals.sort((a, b) => new Date(b.date) - new Date(a.date));
        // For race/sprint: find the last interval with a meaningful gap.
        // The fastest-lap driver's final interval may show gap_to_leader===0 (they crossed
        // the line last in a telemetry snapshot). Walk backwards to find the last non-null,
        // non-zero reading; only fall back to 0 if truly P1.
        let chosenInt = dIntervals[0];
        if ((chosenInt.gap_to_leader === null || chosenInt.gap_to_leader === 0) && pos !== 1) {
          const nonZero = dIntervals.find(i => i.gap_to_leader !== null && i.gap_to_leader !== 0);
          if (nonZero) chosenInt = nonZero;
        }
        if (pos === 1 && (chosenInt.gap_to_leader === null || chosenInt.gap_to_leader === 0)) {
          gapText = 'LEADER';
        } else if (chosenInt.gap_to_leader === null || chosenInt.gap_to_leader === 0) {
          gapText = '--';
        } else if (typeof chosenInt.gap_to_leader === 'string') {
          gapText = chosenInt.gap_to_leader;
        } else {
          gapText = `+${chosenInt.gap_to_leader.toFixed(3)}s`;
        }
      } else if (pos === 1) {
        gapText = 'LEADER';
      }
    }

    return {
      driver: d,
      pos,
      lapsCount,
      bestLap,
      gapText
    };
  });

  // Sort drivers by official position (or fallback by best lap time)
  driverStats.sort((a, b) => a.pos - b.pos);

  // Preserve official finishing position when available
  driverStats.forEach((item, idx) => {
    item.displayPos = (item.pos <= 30) ? item.pos : (idx + 1);
  });

  // Calculate points
  const racePointsTable = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const sprintPointsTable = [8, 7, 6, 5, 4, 3, 2, 1];

  tbody.innerHTML = '';
  driverStats.forEach(stat => {
    const tr = document.createElement('tr');

    // Position Badge
    let badgeClass = 'pos-badge';
    if (stat.displayPos === 1) badgeClass += ' gold';
    else if (stat.displayPos === 2) badgeClass += ' silver';
    else if (stat.displayPos === 3) badgeClass += ' bronze';

    // Points calculation
    let pointsHtml = '<span style="color:var(--color-text-muted)">--</span>';
    if ((isRace || isSprint) && isFinished) {
      let pts = 0;
      const ptTable = isRace ? racePointsTable : sprintPointsTable;
      if (stat.displayPos <= ptTable.length) {
        pts = ptTable[stat.displayPos - 1];
      }
      if (isRace && stat.displayPos <= 10 && stat.driver.driver_number === overallFastestDriver) {
        pts += 1;
      }
      if (pts > 0) {
        pointsHtml = `<span class="points-pill">+${pts} PTS</span>`;
      } else {
        pointsHtml = `<span style="color:var(--color-text-muted)">0</span>`;
      }
    }

    // Best Lap formatting with purple highlight
    let bestLapHtml = stat.bestLap ? formatLapTime(stat.bestLap) : '--:--.---';
    if (stat.driver.driver_number === overallFastestDriver && stat.bestLap) {
      bestLapHtml = `<span style="color:#a855f7;font-weight:700;"><i class="fa-solid fa-bolt"></i> ${bestLapHtml}</span>`;
    }

    // Fetch year-tied driver details
    const year = document.getElementById('year-select')?.value || '2024';
    const acronym = stat.driver.name_acronym;
    const { number, color } = getDriverDetails(acronym, year, stat.driver.driver_number, stat.driver.team_colour ? `#${stat.driver.team_colour}` : '#777777');
    const friendlyTeam = getFriendlyTeamName(stat.driver.team_name);

    // Gap Pill
    const gapClass = stat.gapText === 'LEADER' ? 'gap-pill' : 'gap-pill';

    tr.innerHTML = `
      <td><span class="${badgeClass}">${stat.displayPos}</span></td>
      <td>
        <div class="driver-cell">
          <span class="driver-badge" style="--team-color: ${color}; color: ${getContrastColor(color)}; margin-right: 8px;">${number}</span>
          <div>
            <div class="driver-name-cell">${stat.driver.full_name || stat.driver.name_acronym}</div>
            <div class="driver-num-cell">${friendlyTeam}</div>
          </div>
        </div>
      </td>
      <td>${friendlyTeam}</td>
      <td>${stat.lapsCount}</td>
      <td>${bestLapHtml}</td>
      <td><span class="${gapClass}">${stat.gapText}</span></td>
      <td>${pointsHtml}</td>
    `;
    tbody.appendChild(tr);
  });
}

/* =========================================
   JOLPI ERGAST INSTANT STANDINGS & STORY
========================================= */
async function loadSeasonStandingsFromErgast(year) {
  try {
    const [driversRes, constructorsRes] = await Promise.all([
      fetch(`${JOLPI_BASE}/${year}/driverStandings.json`),
      fetch(`${JOLPI_BASE}/${year}/constructorStandings.json`)
    ]);

    if (!driversRes.ok || !constructorsRes.ok) return null;

    const driversJson = await driversRes.json();
    const constructorsJson = await constructorsRes.json();

    const dStandings = driversJson.MRData?.StandingsTable?.StandingsLists?.[0]?.DriverStandings || [];
    const cStandings = constructorsJson.MRData?.StandingsTable?.StandingsLists?.[0]?.ConstructorStandings || [];

    if (dStandings.length === 0) return null;

    const driversList = dStandings.map(item => {
      const d = item.Driver;
      const c = item.Constructors?.[0] || {};
      const teamName = getFriendlyTeamName(c.name);
      const colour = TEAM_HEX_MAP[teamName] || '777777';
      return {
        driver_number: d.permanentNumber || '--',
        name: `${d.givenName} ${d.familyName}`,
        acronym: d.code || d.familyName.substring(0, 3).toUpperCase(),
        team: teamName,
        colour,
        points: parseFloat(item.points) || 0,
        wins: parseInt(item.wins) || 0,
        podiums: 0
      };
    });

    const constructorsList = cStandings.map(item => {
      const c = item.Constructor;
      const teamName = getFriendlyTeamName(c.name);
      const colour = TEAM_HEX_MAP[teamName] || '777777';
      return {
        team: teamName,
        colour,
        points: parseFloat(item.points) || 0,
        wins: parseInt(item.wins) || 0,
        podiums: 0
      };
    });

    return { driversList, constructorsList };
  } catch (err) {
    console.warn(`Ergast API not available for ${year}:`, err);
    return null;
  }
}

async function loadSeasonStoryFromErgast(year) {
  try {
    const offsets = [0, 100, 200, 300, 400, 500];
    const pages = await Promise.all([
      ...offsets.map(off => fetch(`${JOLPI_BASE}/${year}/results.json?limit=100&offset=${off}`).then(r => r.json()).catch(() => null)),
      fetch(`${JOLPI_BASE}/${year}/sprint.json?limit=100&offset=0`).then(r => r.json()).catch(() => null),
      fetch(`${JOLPI_BASE}/${year}/sprint.json?limit=100&offset=100`).then(r => r.json()).catch(() => null)
    ]);

    const allRoundsMap = {};
    pages.slice(0, offsets.length).forEach(page => {
      const races = page?.MRData?.RaceTable?.Races || [];
      races.forEach(r => {
        const roundNum = parseInt(r.round);
        if (!allRoundsMap[roundNum]) {
          allRoundsMap[roundNum] = { round: roundNum, raceName: r.raceName.replace('Grand Prix', 'GP'), results: [], sprintResults: [] };
        }
        allRoundsMap[roundNum].results.push(...r.Results);
      });
    });

    const sprintPages = pages.slice(offsets.length);
    sprintPages.forEach(sprintPage => {
      const sprintRaces = sprintPage?.MRData?.RaceTable?.Races || [];
      sprintRaces.forEach(r => {
        const roundNum = parseInt(r.round);
        if (allRoundsMap[roundNum]) {
          allRoundsMap[roundNum].sprintResults.push(...r.SprintResults);
        }
      });
    });

    const rounds = Object.values(allRoundsMap).sort((a, b) => a.round - b.round);
    if (rounds.length === 0) return null;

    const roundLabels = [];
    const driverTotals = {}; // code -> cumulative
    const constructorTotals = {}; // team -> cumulative
    const driverPodiums = {}; // code -> count
    const constructorPodiums = {}; // team -> count
    const driverInfoMap = {};
    const constructorInfoMap = {};

    rounds.forEach(rnd => {
      roundLabels.push(`R${rnd.round} ${rnd.raceName}`);

      rnd.sprintResults.forEach(res => {
        const code = res.Driver.code || res.Driver.familyName.substring(0, 3).toUpperCase();
        const team = getFriendlyTeamName(res.Constructor.name);
        const pts = parseFloat(res.points) || 0;
        driverTotals[code] = (driverTotals[code] || 0) + pts;
        constructorTotals[team] = (constructorTotals[team] || 0) + pts;
      });

      rnd.results.forEach(res => {
        const code = res.Driver.code || res.Driver.familyName.substring(0, 3).toUpperCase();
        const team = getFriendlyTeamName(res.Constructor.name);
        const pts = parseFloat(res.points) || 0;
        const pos = parseInt(res.position);
        const colour = TEAM_HEX_MAP[team] || '777777';

        driverTotals[code] = (driverTotals[code] || 0) + pts;
        constructorTotals[team] = (constructorTotals[team] || 0) + pts;

        if (pos <= 3) {
          driverPodiums[code] = (driverPodiums[code] || 0) + 1;
          constructorPodiums[team] = (constructorPodiums[team] || 0) + 1;
        }

        if (!driverInfoMap[code]) {
          driverInfoMap[code] = { name: `${res.Driver.givenName} ${res.Driver.familyName}`, code, team, colour, progression: [] };
        }
        if (!constructorInfoMap[team]) {
          constructorInfoMap[team] = { team, colour, progression: [] };
        }
      });

      Object.keys(driverInfoMap).forEach(code => {
        driverInfoMap[code].progression.push(driverTotals[code] || 0);
      });
      Object.keys(constructorInfoMap).forEach(team => {
        constructorInfoMap[team].progression.push(constructorTotals[team] || 0);
      });
    });

    return {
      labels: roundLabels,
      drivers: Object.values(driverInfoMap).sort((a, b) => (b.progression[b.progression.length - 1] || 0) - (a.progression[a.progression.length - 1] || 0)),
      constructors: Object.values(constructorInfoMap).sort((a, b) => (b.progression[b.progression.length - 1] || 0) - (a.progression[a.progression.length - 1] || 0)),
      driverPodiums,
      constructorPodiums
    };
  } catch (err) {
    console.warn(`Error loading season story for ${year}:`, err);
    return null;
  }
}

function renderSeasonStoryCharts(storyData) {
  if (!storyData) return;

  const dCanvas = document.getElementById('driversSeasonStoryChart');
  const cCanvas = document.getElementById('constructorsSeasonStoryChart');
  const year = document.getElementById('year-select')?.value || '2024';

  if (driversStoryChartInstance) driversStoryChartInstance.destroy();
  if (constructorsStoryChartInstance) constructorsStoryChartInstance.destroy();

  // Drivers Progression (filter by selected sidebar drivers, or top 6 if empty)
  let driversToShow = storyData.drivers;
  if (state.selectedChampDrivers && state.selectedChampDrivers.size > 0) {
    driversToShow = storyData.drivers.filter(d => state.selectedChampDrivers.has(d.code));
  } else {
    driversToShow = storyData.drivers.slice(0, 6);
  }

  const driverDatasets = driversToShow.map(d => {
    const { color } = getDriverDetails(d.code, year, '', `#${d.colour}`);
    return {
      label: `${d.code} (${d.team})`,
      data: d.progression,
      borderColor: color,
      backgroundColor: color + '20',
      borderWidth: 3,
      tension: 0.3,
      pointRadius: 4,
      pointHoverRadius: 6
    };
  });

  if (dCanvas) {
    driversStoryChartInstance = new Chart(dCanvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: storyData.labels,
        datasets: driverDatasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: { color: '#e2e8f0', font: { family: 'Outfit', weight: 600 } }
          },
          tooltip: {
            mode: 'index',
            intersect: false
          }
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: '#94a3b8', maxRotation: 45, minRotation: 45 }
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: '#94a3b8' },
            title: { display: true, text: 'Cumulative Championship Points', color: '#94a3b8' }
          }
        }
      }
    });
  }

  // Constructors Progression (filter by selected sidebar constructors, or top 6 if empty)
  let constructorsToShow = storyData.constructors;
  if (state.selectedChampConstructors && state.selectedChampConstructors.size > 0) {
    constructorsToShow = storyData.constructors.filter(c => state.selectedChampConstructors.has(c.team));
  } else {
    constructorsToShow = storyData.constructors.slice(0, 6);
  }

  const constructorDatasets = constructorsToShow.map(c => ({
    label: c.team,
    data: c.progression,
    borderColor: `#${c.colour}`,
    backgroundColor: `#${c.colour}20`,
    borderWidth: 3,
    tension: 0.3,
    pointRadius: 4,
    pointHoverRadius: 6
  }));

  if (cCanvas) {
    constructorsStoryChartInstance = new Chart(cCanvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: storyData.labels,
        datasets: constructorDatasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: { color: '#e2e8f0', font: { family: 'Outfit', weight: 600 } }
          },
          tooltip: {
            mode: 'index',
            intersect: false
          }
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: '#94a3b8', maxRotation: 45, minRotation: 45 }
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: '#94a3b8' },
            title: { display: true, text: 'Cumulative Constructor Points', color: '#94a3b8' }
          }
        }
      }
    });
  }
}

async function preloadLast3Seasons() {
  const yearsToPreload = ['2025', '2024', '2023'];
  for (const y of yearsToPreload) {
    if (!championshipCache[y]) {
      const [standingsData, storyData] = await Promise.all([
        loadSeasonStandingsFromErgast(y),
        loadSeasonStoryFromErgast(y)
      ]);
      if (standingsData && storyData) {
        standingsData.driversList.forEach(d => {
          d.podiums = storyData.driverPodiums[d.acronym] || 0;
        });
        standingsData.constructorsList.forEach(c => {
          c.podiums = storyData.constructorPodiums[c.team] || 0;
        });
        championshipCache[y] = standingsData;
        seasonStoryCache[y] = storyData;
      }
    }
  }
}

/* =========================================
   CHAMPIONSHIP STANDINGS & STORY ENGINE
========================================= */
async function renderChampionshipStandings() {
  const driversBody = document.getElementById('drivers-champ-body');
  const constructorsBody = document.getElementById('constructors-champ-body');
  const year = document.getElementById('year-select').value;

  // Check fast caches first
  if (championshipCache[year] && seasonStoryCache[year]) {
    populateChampionshipTables(championshipCache[year]);
    updateDriverListUI();
    renderSeasonStoryCharts(seasonStoryCache[year]);
    return;
  }

  setStatus(`Loading instant official ${year} championship standings & season story...`, true);

  const [standingsData, storyData] = await Promise.all([
    loadSeasonStandingsFromErgast(year),
    loadSeasonStoryFromErgast(year)
  ]);

  if (standingsData) {
    if (storyData) {
      standingsData.driversList.forEach(d => {
        d.podiums = storyData.driverPodiums[d.acronym] || 0;
      });
      standingsData.constructorsList.forEach(c => {
        c.podiums = storyData.constructorPodiums[c.team] || 0;
      });
    }
    championshipCache[year] = standingsData;
    populateChampionshipTables(standingsData);
    updateDriverListUI();
  } else {
    driversBody.innerHTML = `<tr><td colspan="6" class="loading-cell">No completed championship standings available yet for ${year}</td></tr>`;
    constructorsBody.innerHTML = `<tr><td colspan="5" class="loading-cell">No completed championship standings available yet for ${year}</td></tr>`;
  }

  if (storyData) {
    seasonStoryCache[year] = storyData;
    renderSeasonStoryCharts(storyData);
  }

  setStatus(`Loaded official ${year} championship standings & progression`, false);
}

function populateChampionshipTables({ driversList, constructorsList }) {
  const driversBody = document.getElementById('drivers-champ-body');
  const constructorsBody = document.getElementById('constructors-champ-body');
  const year = document.getElementById('year-select')?.value || '2024';

  // Populate Drivers Table
  driversBody.innerHTML = '';
  driversList.forEach((d, index) => {
    const rank = index + 1;
    let badgeClass = 'pos-badge';
    if (rank === 1) badgeClass += ' gold';
    else if (rank === 2) badgeClass += ' silver';
    else if (rank === 3) badgeClass += ' bronze';

    const { number, color } = getDriverDetails(d.acronym, year, d.driver_number, d.colour ? `#${d.colour}` : '#777777');

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="${badgeClass}">${rank}</span></td>
      <td>
        <div class="driver-cell">
          <span class="driver-badge" style="--team-color: ${color}; color: ${getContrastColor(color)}; margin-right: 8px;">${number}</span>
          <div>
            <div class="driver-name-cell">${d.name}</div>
            <div class="driver-num-cell">${d.team}</div>
          </div>
        </div>
      </td>
      <td>${d.team}</td>
      <td>${d.wins}</td>
      <td>${d.podiums || 0}</td>
      <td><span class="points-pill">${d.points} PTS</span></td>
    `;
    driversBody.appendChild(tr);
  });

  // Populate Constructors Table
  constructorsBody.innerHTML = '';
  constructorsList.forEach((c, index) => {
    const rank = index + 1;
    let badgeClass = 'pos-badge';
    if (rank === 1) badgeClass += ' gold';
    else if (rank === 2) badgeClass += ' silver';
    else if (rank === 3) badgeClass += ' bronze';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="${badgeClass}">${rank}</span></td>
      <td>
        <div class="driver-cell">
          <div class="team-indicator" style="background-color: #${c.colour}"></div>
          <div class="driver-name-cell">${c.team}</div>
        </div>
      </td>
      <td>${c.wins}</td>
      <td>${c.podiums || 0}</td>
      <td><span class="points-pill">${c.points} PTS</span></td>
    `;
    constructorsBody.appendChild(tr);
  });
}

/* =========================================
   LAP ANALYTICS TAB ENGINE & TELEMETRY
========================================= */

function getLapCompound(lap) {
  if (!lap || !lap.lap_number || !state.stints || state.stints.length === 0) return 'UNKNOWN';
  const driverStints = state.stints.filter(s => s.driver_number === lap.driver_number);
  const matchingStint = driverStints.find(s => {
    const start = s.lap_start || 1;
    const end = s.lap_end || 999;
    return lap.lap_number >= start && lap.lap_number <= end;
  });
  return matchingStint ? (matchingStint.compound || 'UNKNOWN').toUpperCase() : 'UNKNOWN';
}

function formatLapTimeDisplay(secs) {
  if (!secs || Number.isNaN(secs) || secs <= 0) return '--:--.---';
  const mins = Math.floor(secs / 60);
  const remSecs = (secs % 60).toFixed(3).padStart(6, '0');
  return mins > 0 ? `${mins}:${remSecs}` : `${remSecs}s`;
}

function formatSectorDisplay(secs) {
  if (!secs || Number.isNaN(secs) || secs <= 0) return '--.---s';
  return `${Number(secs).toFixed(3)}s`;
}

function formatDeltaDisplay(deltaSecs) {
  if (deltaSecs === null || deltaSecs === undefined || Number.isNaN(deltaSecs)) return '--';
  const sign = deltaSecs > 0 ? '+' : '';
  return `${sign}${Number(deltaSecs).toFixed(3)}s`;
}

function getDriverLapStats(driverNum, mode, tireFilter) {
  if (!driverNum || !state.laps || state.laps.length === 0) {
    return { valid: false };
  }
  const num = Number(driverNum);
  const driverLaps = state.laps.filter(l => {
    if (Number(l.driver_number) !== num) return false;
    if (!l.lap_duration || l.lap_duration <= 30) return false;
    if (tireFilter && tireFilter !== 'ALL') {
      const comp = getLapCompound(l);
      if (comp !== tireFilter) return false;
    }
    return true;
  });

  if (driverLaps.length === 0) {
    return { valid: false };
  }

  if (mode === 'FASTEST') {
    let bestLap = driverLaps[0];
    driverLaps.forEach(l => {
      if (l.lap_duration < bestLap.lap_duration) bestLap = l;
    });
    return {
      valid: true,
      driverNum: num,
      mode,
      tire: tireFilter,
      lapTime: bestLap.lap_duration,
      s1: bestLap.duration_sector_1 || null,
      s2: bestLap.duration_sector_2 || null,
      s3: bestLap.duration_sector_3 || null,
      lapNumber: bestLap.lap_number,
      dateStart: bestLap.date_start,
      lapCount: driverLaps.length
    };
  } else {
    // AVERAGE mode
    let totalTime = 0, countTime = 0;
    let totalS1 = 0, countS1 = 0;
    let totalS2 = 0, countS2 = 0;
    let totalS3 = 0, countS3 = 0;

    let repLap = driverLaps[0];
    driverLaps.forEach(l => {
      totalTime += l.lap_duration;
      countTime++;
      if (l.duration_sector_1 > 0) { totalS1 += l.duration_sector_1; countS1++; }
      if (l.duration_sector_2 > 0) { totalS2 += l.duration_sector_2; countS2++; }
      if (l.duration_sector_3 > 0) { totalS3 += l.duration_sector_3; countS3++; }
      if (l.lap_duration < repLap.lap_duration) repLap = l;
    });

    return {
      valid: true,
      driverNum: num,
      mode,
      tire: tireFilter,
      lapTime: countTime > 0 ? totalTime / countTime : null,
      s1: countS1 > 0 ? totalS1 / countS1 : null,
      s2: countS2 > 0 ? totalS2 / countS2 : null,
      s3: countS3 > 0 ? totalS3 / countS3 : null,
      lapNumber: repLap ? repLap.lap_number : null,
      dateStart: repLap ? repLap.date_start : null,
      repLapDuration: repLap ? repLap.lap_duration : null,
      lapCount: countTime
    };
  }
}

function initLapAnalyticsUI() {
  const selectA = document.getElementById('lap-driver-a');
  const selectB = document.getElementById('lap-driver-b');
  if (!selectA || !selectB) return;

  // Populate driver selectors
  const currentValA = selectA.value || lapAnalyticsState.driverA;
  const currentValB = selectB.value || lapAnalyticsState.driverB;

  selectA.innerHTML = '<option value="">Select Driver A...</option>';
  selectB.innerHTML = '<option value="">Select Driver B...</option>';

  const currentYear = document.getElementById('year-select')?.value || DEFAULT_YEAR;
  state.drivers.forEach(d => {
    const details = getDriverDetails(d.name_acronym, currentYear, d.driver_number);
    const teamName = getFriendlyTeamName(details.team || d.team_name);
    const label = details.number ? `#${details.number} ${d.name_acronym} (${teamName})` : `${d.name_acronym} (${teamName})`;
    const optA = document.createElement('option');
    optA.value = d.driver_number;
    optA.textContent = label;
    selectA.appendChild(optA);

    const optB = document.createElement('option');
    optB.value = d.driver_number;
    optB.textContent = label;
    selectB.appendChild(optB);
  });

  // Default auto-selection if none selected
  if (state.drivers.length >= 2) {
    if (!currentValA || !state.drivers.some(d => String(d.driver_number) === String(currentValA))) {
      selectA.value = state.drivers[0].driver_number;
      lapAnalyticsState.driverA = state.drivers[0].driver_number;
    } else {
      selectA.value = currentValA;
      lapAnalyticsState.driverA = currentValA;
    }

    if (!currentValB || !state.drivers.some(d => String(d.driver_number) === String(currentValB))) {
      selectB.value = state.drivers[1].driver_number;
      lapAnalyticsState.driverB = state.drivers[1].driver_number;
    } else {
      selectB.value = currentValB;
      lapAnalyticsState.driverB = currentValB;
    }
  }

  if (!lapAnalyticsState.initialized) {
    lapAnalyticsState.initialized = true;

    ['lap-driver-a', 'lap-mode-a', 'lap-tire-a', 'lap-driver-b', 'lap-mode-b', 'lap-tire-b'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', () => {
        updateLapAnalyticsUI();
      });
    });

    document.getElementById('track-fullscreen-btn')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const card = document.getElementById('track-overlay-card');
      if (card) {
        card.classList.toggle('fullscreen-track');
        const isFull = card.classList.contains('fullscreen-track');
        btn.innerHTML = isFull 
          ? '<i class="fa-solid fa-compress"></i> Exit Fullscreen' 
          : '<i class="fa-solid fa-expand"></i> Fullscreen';
        
        // Redraw canvas locally to adapt to the new size without network requests
        if (lapAnimation.pointsA.length > 0) {
          setTimeout(() => {
            drawTrackOverlayCanvas(
              lapAnimation.canvas,
              lapAnimation.pointsA,
              lapAnimation.pointsB,
              lapAnimation.colorA,
              lapAnimation.colorB,
              lapAnimation.currentTime || null
            );
          }, 50); // slight timeout to let DOM render styles
        }
      }
    });

    document.getElementById('track-play-btn')?.addEventListener('click', () => {
      toggleLapAnimation();
    });

    document.getElementById('track-anim-slider')?.addEventListener('input', (e) => {
      scrubLapAnimation(parseFloat(e.target.value));
    });

    document.getElementById('track-reset-zoom-btn')?.addEventListener('click', () => {
      trackZoom = 1.0;
      trackPanX = 0;
      trackPanY = 0;
      updateLapAnalyticsUI();
    });

    document.getElementById('track-sector-range')?.addEventListener('change', () => {
      stopLapAnimation();
      const { startTime, endTime } = getSectorLimits();
      lapAnimation.currentTime = startTime;
      const timerText = document.getElementById('track-anim-time');
      if (timerText) {
        timerText.textContent = `${lapAnimation.currentTime.toFixed(2)}s / ${endTime.toFixed(2)}s`;
      }
      const slider = document.getElementById('track-anim-slider');
      if (slider) {
        slider.value = 0;
      }
      if (lapAnimation.canvas && lapAnimation.pointsA.length > 0) {
        drawTrackOverlayCanvas(
          lapAnimation.canvas,
          lapAnimation.pointsA,
          lapAnimation.pointsB,
          lapAnimation.colorA,
          lapAnimation.colorB,
          lapAnimation.currentTime
        );
      }
    });

    // Zoom/Pan events on the canvas
    const canvas = document.getElementById('trackOverlayCanvas');
    if (canvas) {
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const zoomFactor = 1.15;
        if (e.deltaY < 0) {
          trackZoom = Math.min(25, trackZoom * zoomFactor);
        } else {
          trackZoom = Math.max(1.0, trackZoom / zoomFactor);
        }
        if (trackZoom === 1.0) {
          trackPanX = 0;
          trackPanY = 0;
        }
        if (lapAnimation.pointsA.length > 0) {
          drawTrackOverlayCanvas(
            lapAnimation.canvas,
            lapAnimation.pointsA,
            lapAnimation.pointsB,
            lapAnimation.colorA,
            lapAnimation.colorB,
            lapAnimation.currentTime || null
          );
        }
      }, { passive: false });

      canvas.addEventListener('mousedown', (e) => {
        isPanningTrack = true;
        panStartX = e.clientX;
        panStartY = e.clientY;
        canvas.style.cursor = 'grabbing';
      });

      window.addEventListener('mousemove', (e) => {
        if (!isPanningTrack) return;
        const dx = e.clientX - panStartX;
        const dy = e.clientY - panStartY;
        trackPanX += dx;
        trackPanY += dy;
        panStartX = e.clientX;
        panStartY = e.clientY;
        
        if (lapAnimation.pointsA.length > 0) {
          drawTrackOverlayCanvas(
            lapAnimation.canvas,
            lapAnimation.pointsA,
            lapAnimation.pointsB,
            lapAnimation.colorA,
            lapAnimation.colorB,
            lapAnimation.currentTime || null
          );
        }
      });

      window.addEventListener('mouseup', () => {
        if (isPanningTrack) {
          isPanningTrack = false;
          canvas.style.cursor = 'grab';
        }
      });
    }
  }

  updateLapAnalyticsUI();
}

function updateLapAnalyticsUI() {
  stopLapAnimation();
  const driverAVal = document.getElementById('lap-driver-a')?.value;
  const modeAVal = document.getElementById('lap-mode-a')?.value || 'FASTEST';
  const tireAVal = document.getElementById('lap-tire-a')?.value || 'ALL';

  const driverBVal = document.getElementById('lap-driver-b')?.value;
  const modeBVal = document.getElementById('lap-mode-b')?.value || 'AVERAGE';
  const tireBVal = document.getElementById('lap-tire-b')?.value || 'ALL';

  lapAnalyticsState.driverA = driverAVal;
  lapAnalyticsState.modeA = modeAVal;
  lapAnalyticsState.tireA = tireAVal;
  lapAnalyticsState.driverB = driverBVal;
  lapAnalyticsState.modeB = modeBVal;
  lapAnalyticsState.tireB = tireBVal;

  const currentYear = document.getElementById('year-select')?.value || DEFAULT_YEAR;

  const driverAObj = state.drivers.find(d => String(d.driver_number) === String(driverAVal));
  const driverBObj = state.drivers.find(d => String(d.driver_number) === String(driverBVal));

  const detailsA = driverAObj ? getDriverDetails(driverAObj.name_acronym, currentYear, driverAObj.driver_number) : null;
  const detailsB = driverBObj ? getDriverDetails(driverBObj.name_acronym, currentYear, driverBObj.driver_number) : null;

  // Update badges
  const badgeAEl = document.getElementById('lap-badge-a');
  if (badgeAEl && driverAObj && detailsA) {
    badgeAEl.textContent = detailsA.number ? `#${detailsA.number} ${driverAObj.name_acronym}` : driverAObj.name_acronym;
    badgeAEl.style.backgroundColor = detailsA.color;
  }
  const badgeBEl = document.getElementById('lap-badge-b');
  if (badgeBEl && driverBObj && detailsB) {
    badgeBEl.textContent = detailsB.number ? `#${detailsB.number} ${driverBObj.name_acronym}` : driverBObj.name_acronym;
    badgeBEl.style.backgroundColor = detailsB.color;
  }

  const statsA = getDriverLapStats(driverAVal, modeAVal, tireAVal);
  const statsB = getDriverLapStats(driverBVal, modeBVal, tireBVal);

  // Update Summary Previews
  const sumAEl = document.getElementById('lap-summary-a');
  if (sumAEl) {
    if (statsA.valid) {
      const meta = statsA.mode === 'FASTEST'
        ? `Lap ${statsA.lapNumber} (${statsA.tire === 'ALL' ? 'Best' : statsA.tire})`
        : `Avg of ${statsA.lapCount} laps (${statsA.tire === 'ALL' ? 'All Tires' : statsA.tire})`;
      sumAEl.innerHTML = `
        <span class="lap-time-value">${formatLapTimeDisplay(statsA.lapTime)}</span>
        <span class="lap-meta-info">${meta}</span>
      `;
    } else {
      sumAEl.innerHTML = `
        <span class="lap-time-value">--:--.---</span>
        <span class="lap-meta-info">No laps matching filter</span>
      `;
    }
  }

  const sumBEl = document.getElementById('lap-summary-b');
  if (sumBEl) {
    if (statsB.valid) {
      const meta = statsB.mode === 'FASTEST'
        ? `Lap ${statsB.lapNumber} (${statsB.tire === 'ALL' ? 'Best' : statsB.tire})`
        : `Avg of ${statsB.lapCount} laps (${statsB.tire === 'ALL' ? 'All Tires' : statsB.tire})`;
      sumBEl.innerHTML = `
        <span class="lap-time-value">${formatLapTimeDisplay(statsB.lapTime)}</span>
        <span class="lap-meta-info">${meta}</span>
      `;
    } else {
      sumBEl.innerHTML = `
        <span class="lap-time-value">--:--.---</span>
        <span class="lap-meta-info">No laps matching filter</span>
      `;
    }
  }

  // Update Overall Gap Center
  const overallDeltaEl = document.getElementById('lap-overall-delta');
  if (overallDeltaEl) {
    if (statsA.valid && statsB.valid && statsA.lapTime && statsB.lapTime) {
      const diff = statsA.lapTime - statsB.lapTime;
      const leader = diff < 0 ? (driverAObj?.name_acronym || 'A') : (driverBObj?.name_acronym || 'B');
      overallDeltaEl.innerHTML = `
        <span class="delta-label">${leader} FASTER</span>
        <span class="delta-value">${formatDeltaDisplay(Math.abs(diff))}</span>
      `;
    } else {
      overallDeltaEl.innerHTML = `
        <span class="delta-label">GAP</span>
        <span class="delta-value">--.---s</span>
      `;
    }
  }

  // Update Sector Cards
  const nameAStr = driverAObj?.name_acronym || 'Driver A';
  const nameBStr = driverBObj?.name_acronym || 'Driver B';

  // Sector 1
  document.getElementById('sec1-name-a').textContent = nameAStr;
  document.getElementById('sec1-name-b').textContent = nameBStr;
  document.getElementById('sec1-time-a').textContent = statsA.valid ? formatSectorDisplay(statsA.s1) : '--.---s';
  document.getElementById('sec1-time-b').textContent = statsB.valid ? formatSectorDisplay(statsB.s1) : '--.---s';
  updateSectorDeltaPill('sec1-delta-pill', statsA.s1, statsB.s1, nameAStr, nameBStr);

  // Sector 2
  document.getElementById('sec2-name-a').textContent = nameAStr;
  document.getElementById('sec2-name-b').textContent = nameBStr;
  document.getElementById('sec2-time-a').textContent = statsA.valid ? formatSectorDisplay(statsA.s2) : '--.---s';
  document.getElementById('sec2-time-b').textContent = statsB.valid ? formatSectorDisplay(statsB.s2) : '--.---s';
  updateSectorDeltaPill('sec2-delta-pill', statsA.s2, statsB.s2, nameAStr, nameBStr);

  // Sector 3
  document.getElementById('sec3-name-a').textContent = nameAStr;
  document.getElementById('sec3-name-b').textContent = nameBStr;
  document.getElementById('sec3-time-a').textContent = statsA.valid ? formatSectorDisplay(statsA.s3) : '--.---s';
  document.getElementById('sec3-time-b').textContent = statsB.valid ? formatSectorDisplay(statsB.s3) : '--.---s';
  updateSectorDeltaPill('sec3-delta-pill', statsA.s3, statsB.s3, nameAStr, nameBStr);

  // Total Lap Card
  document.getElementById('total-name-a').textContent = nameAStr;
  document.getElementById('total-name-b').textContent = nameBStr;
  document.getElementById('total-time-a').textContent = statsA.valid ? formatLapTimeDisplay(statsA.lapTime) : '--:--.---';
  document.getElementById('total-time-b').textContent = statsB.valid ? formatLapTimeDisplay(statsB.lapTime) : '--:--.---';
  updateSectorDeltaPill('total-delta-pill', statsA.lapTime, statsB.lapTime, nameAStr, nameBStr, true);

  // Render Charts & Track Overlay
  renderLapAnalyticsSectorChart(statsA, statsB, driverAObj, detailsA, driverBObj, detailsB);
  renderLapAnalyticsTrackOverlay(statsA, statsB, driverAObj, detailsA, driverBObj, detailsB);
}

function updateSectorDeltaPill(elementId, valA, valB, nameA, nameB, isTotal = false) {
  const pill = document.getElementById(elementId);
  if (!pill) return;
  pill.classList.remove('faster-a', 'faster-b');

  if (!valA || !valB || Number.isNaN(valA) || Number.isNaN(valB)) {
    pill.textContent = 'Delta: --';
    return;
  }

  const diff = valA - valB;
  if (Math.abs(diff) < 0.001) {
    pill.textContent = 'Identical';
    return;
  }

  if (diff < 0) {
    pill.classList.add('faster-a');
    pill.textContent = `${nameA} -${Math.abs(diff).toFixed(3)}s`;
  } else {
    pill.classList.add('faster-b');
    pill.textContent = `${nameB} -${Math.abs(diff).toFixed(3)}s`;
  }
}

function renderLapAnalyticsSectorChart(statsA, statsB, driverAObj, detailsA, driverBObj, detailsB) {
  const canvas = document.getElementById('lapAnalyticsSectorChart');
  if (!canvas) return;

  if (lapAnalyticsSectorChartInstance) {
    lapAnalyticsSectorChartInstance.destroy();
    lapAnalyticsSectorChartInstance = null;
  }

  const labelA = driverAObj ? `${driverAObj.name_acronym} (${statsA.mode})` : 'Driver A';
  const labelB = driverBObj ? `${driverBObj.name_acronym} (${statsB.mode})` : 'Driver B';

  const colorA = detailsA ? detailsA.color : '#3671c6';
  const colorB = detailsB ? detailsB.color : '#ff8000';

  const dataA = statsA.valid ? [statsA.s1 || 0, statsA.s2 || 0, statsA.s3 || 0] : [0, 0, 0];
  const dataB = statsB.valid ? [statsB.s1 || 0, statsB.s2 || 0, statsB.s3 || 0] : [0, 0, 0];

  lapAnalyticsSectorChartInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: ['Sector 1', 'Sector 2', 'Sector 3'],
      datasets: [
        {
          label: labelA,
          data: dataA,
          backgroundColor: colorA,
          borderRadius: 6
        },
        {
          label: labelB,
          data: dataB,
          backgroundColor: colorB,
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: { color: '#e2e8f0', font: { family: 'Inter', weight: '600' } }
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${Number(ctx.raw).toFixed(3)}s`
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.06)' },
          ticks: { color: '#94a3b8', font: { weight: '600' } }
        },
        y: {
          grid: { color: 'rgba(255, 255, 255, 0.06)' },
          ticks: {
            color: '#94a3b8',
            callback: val => `${val}s`
          }
        }
      }
    }
  });
}

async function renderLapAnalyticsTrackOverlay(statsA, statsB, driverAObj, detailsA, driverBObj, detailsB) {
  const canvas = document.getElementById('trackOverlayCanvas');
  const loadingOverlay = document.getElementById('track-loading-overlay');
  if (!canvas) return;

  // Update Legend Labels & Colors
  const dotA = document.getElementById('legend-dot-a');
  const labelA = document.getElementById('legend-label-a');
  if (dotA && labelA && driverAObj) {
    dotA.style.backgroundColor = detailsA ? detailsA.color : '#3671c6';
    labelA.textContent = `${driverAObj.name_acronym} (${statsA.mode})`;
  }

  const dotB = document.getElementById('legend-dot-b');
  const labelB = document.getElementById('legend-label-b');
  if (dotB && labelB && driverBObj) {
    dotB.style.backgroundColor = detailsB ? detailsB.color : '#ff8000';
    labelB.textContent = `${driverBObj.name_acronym} (${statsB.mode})`;
  }

  if (!state.selectedSession?.session_key) return;

  if (loadingOverlay) loadingOverlay.classList.remove('hidden');

  try {
    // Helper to get cached or fetched location points for a driver lap
    const getLapLocationPoints = async (driverNum, stats) => {
      if (!driverNum || !stats || !stats.valid) return [];
      const cacheKey = `${state.selectedSession.session_key}_${driverNum}_${stats.lapNumber || 'rep'}`;
      if (trackLocationCache[cacheKey]) return trackLocationCache[cacheKey];

      let startIso = stats.dateStart;
      let dur = stats.lapTime || stats.repLapDuration || 90;

      if (!startIso) {
        // Fallback: pick any lap for this driver to show the track trace
        const fallbackLap = state.laps.find(l => String(l.driver_number) === String(driverNum) && l.date_start);
        if (fallbackLap) {
          startIso = fallbackLap.date_start;
          dur = fallbackLap.lap_duration || 90;
        }
      }

      if (!startIso) return [];

      const startMs = new Date(startIso).getTime();
      const endMs = startMs + (dur * 1000);
      // Ensure UTC ISO string without URL-encoding issues (+ converted to space)
      const cleanStartIso = new Date(startMs).toISOString();
      const cleanEndIso = new Date(endMs).toISOString();

      const params = {
        session_key: state.selectedSession.session_key,
        driver_number: driverNum,
        'date>': cleanStartIso,
        'date<': cleanEndIso
      };

      const locs = await fetchJSONSafely('location', params);
      if (!locs || !Array.isArray(locs) || locs.length === 0) return [];

      const cleanLocs = [];
      locs.forEach(loc => {
        if (loc.x !== undefined && loc.y !== undefined && loc.date) {
          const t = (new Date(loc.date).getTime() - startMs) / 1000;
          if (t >= 0 && t <= (dur + 0.5)) {
            cleanLocs.push({
              x: loc.x,
              y: loc.y,
              elapsedTime: t
            });
          }
        }
      });

      if (cleanLocs.length === 0) return [];
      cleanLocs.sort((a, b) => a.elapsedTime - b.elapsedTime);

      // Downsample to max ~300 points for crisp canvas drawing, ensuring start and finish are exactly preserved
      const step = Math.max(1, Math.floor(cleanLocs.length / 300));
      const sampled = [];
      for (let i = 0; i < cleanLocs.length; i += step) {
        sampled.push(cleanLocs[i]);
      }
      if (sampled.length > 0 && sampled[sampled.length - 1] !== cleanLocs[cleanLocs.length - 1]) {
        sampled.push(cleanLocs[cleanLocs.length - 1]);
      }

      // Filter out points past the driver's own sector/lap finish to trim extra loops cleanly
      const lapLimit = stats.lapTime || stats.repLapDuration || dur;
      const finalSampled = sampled.filter(p => p.elapsedTime <= lapLimit);

      trackLocationCache[cacheKey] = finalSampled;
      return finalSampled;
    };

    const [pointsA, pointsB] = await Promise.all([
      getLapLocationPoints(driverAObj?.driver_number, statsA),
      getLapLocationPoints(driverBObj?.driver_number, statsB)
    ]);

    lapAnimation.pointsA = pointsA;
    lapAnimation.pointsB = pointsB;
    lapAnimation.colorA = detailsA?.color || '#3671c6';
    lapAnimation.colorB = detailsB?.color || '#ff8000';
    lapAnimation.acronymA = driverAObj?.name_acronym || 'A';
    lapAnimation.acronymB = driverBObj?.name_acronym || 'B';
    lapAnimation.statsA = statsA;
    lapAnimation.statsB = statsB;
    lapAnimation.canvas = canvas;
    lapAnimation.maxTime = Math.max(
      statsA && statsA.lapTime ? statsA.lapTime : (statsA && statsA.repLapDuration ? statsA.repLapDuration : 90),
      statsB && statsB.lapTime ? statsB.lapTime : (statsB && statsB.repLapDuration ? statsB.repLapDuration : 90)
    );

    // Render timeline ticks below the slider bar
    const ticksContainer = document.getElementById('track-sector-ticks');
    if (ticksContainer && statsA.valid && lapAnimation.maxTime > 0) {
      ticksContainer.innerHTML = '';
      
      const s1Ratio = statsA.s1 / lapAnimation.maxTime;
      const s2Ratio = (statsA.s1 + statsA.s2) / lapAnimation.maxTime;
      
      // S1 tick
      const tickS1 = document.createElement('span');
      tickS1.style.position = 'absolute';
      tickS1.style.left = `${s1Ratio * 100}%`;
      tickS1.style.transform = 'translateX(-50%)';
      tickS1.innerHTML = `<span style="opacity:0.35;">|</span><br>S1 (${statsA.s1.toFixed(1)}s)`;
      ticksContainer.appendChild(tickS1);
      
      // S2 tick
      const tickS2 = document.createElement('span');
      tickS2.style.position = 'absolute';
      tickS2.style.left = `${s2Ratio * 100}%`;
      tickS2.style.transform = 'translateX(-50%)';
      tickS2.innerHTML = `<span style="opacity:0.35;">|</span><br>S2 (${(statsA.s1 + statsA.s2).toFixed(1)}s)`;
      ticksContainer.appendChild(tickS2);
      
      // Finish tick
      const tickFinish = document.createElement('span');
      tickFinish.style.position = 'absolute';
      tickFinish.style.right = '0%';
      tickFinish.style.transform = 'translateX(50%)';
      tickFinish.style.textAlign = 'right';
      tickFinish.innerHTML = `<span style="opacity:0.35;">|</span><br>Finish (${lapAnimation.maxTime.toFixed(1)}s)`;
      ticksContainer.appendChild(tickFinish);
    }

    drawTrackOverlayCanvas(canvas, pointsA, pointsB, lapAnimation.colorA, lapAnimation.colorB, null);
  } catch (err) {
    console.error('Error drawing track overlay:', err);
  } finally {
    if (loadingOverlay) loadingOverlay.classList.add('hidden');
  }
}

function drawTrackOverlayCanvas(canvas, pointsA, pointsB, colorA, colorB, currentTime = null) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.parentElement.getBoundingClientRect();
  const width = rect.width || 600;
  const height = rect.height || 350;

  canvas.width = width * dpr;
  canvas.height = height * dpr;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const allPoints = [...pointsA, ...pointsB];
  if (allPoints.length < 5) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No telemetry coordinates available for selected lap window', width / 2, height / 2);
    return;
  }

  // Calculate bounding box
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  allPoints.forEach(p => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  });

  const rangeX = maxX - minX || 1;
  const rangeY = maxY - minY || 1;

  const pad = 40;
  const availW = width - pad * 2;
  const availH = height - pad * 2;

  const scale = Math.min(availW / rangeX, availH / rangeY);

  const transform = (p) => {
    const cx = pad + (p.x - minX) * scale + (availW - rangeX * scale) / 2;
    const cy = height - (pad + (p.y - minY) * scale + (availH - rangeY * scale) / 2);
    const midX = width / 2;
    const midY = height / 2;
    return {
      cx: midX + (cx - midX) * trackZoom + trackPanX,
      cy: midY + (cy - midY) * trackZoom + trackPanY,
      elapsedTime: p.elapsedTime
    };
  };

  // Transform paths to canvas coordinates
  const rawA = pointsA.map(transform);
  const rawB = pointsB.map(transform);
  const offsetAmount = trackZoom > 1.25 ? 0.25 : 2.5;
  const transformedA = offsetPixelPoints(rawA, offsetAmount);
  const transformedB = offsetPixelPoints(rawB, -offsetAmount);

  const statsA = lapAnimation.statsA;
  const statsB = lapAnimation.statsB;
  const timeA = statsA && statsA.lapTime ? statsA.lapTime : (statsA && statsA.repLapDuration ? statsA.repLapDuration : 90);
  const timeB = statsB && statsB.lapTime ? statsB.lapTime : (statsB && statsB.repLapDuration ? statsB.repLapDuration : 90);

  // Helper to get duration of the selected sector/lap segment
  const getSectorDurations = (statsA, statsB) => {
    const sectorVal = document.getElementById('track-sector-range')?.value || 'FULL';
    const timeA = statsA && statsA.lapTime ? statsA.lapTime : (statsA && statsA.repLapDuration ? statsA.repLapDuration : 90);
    const timeB = statsB && statsB.lapTime ? statsB.lapTime : (statsB && statsB.repLapDuration ? statsB.repLapDuration : 90);

    let durA = timeA;
    let durB = timeB;

    if (statsA && statsA.valid && statsB && statsB.valid) {
      if (sectorVal === 'S1') {
        durA = statsA.s1;
        durB = statsB.s1;
      } else if (sectorVal === 'S2') {
        durA = statsA.s2;
        durB = statsB.s2;
      } else if (sectorVal === 'S3') {
        durA = statsA.s3 || (statsA.lapTime - statsA.s1 - statsA.s2);
        durB = statsB.s3 || (statsB.lapTime - statsB.s1 - statsB.s2);
      }
    }
    return { durA, durB, maxDur: Math.max(durA, durB) };
  };

  // Helper to find exact geometric start and end indices on any track path for the selected sector
  const getIndicesForPoints = (pts, stats) => {
    const sectorVal = document.getElementById('track-sector-range')?.value || 'FULL';
    const n = pts.length;
    if (n === 0) return { startIdx: 0, endIdx: 0 };

    const findClosestIndex = (targetTime) => {
      let bestIdx = 0;
      let minDiff = Infinity;
      for (let i = 0; i < n; i++) {
        const diff = Math.abs((pts[i].elapsedTime || 0) - targetTime);
        if (diff < minDiff) {
          minDiff = diff;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const idxS1 = findClosestIndex(stats?.s1 || 30);
    const idxS2 = findClosestIndex((stats?.s1 || 30) + (stats?.s2 || 30));

    if (sectorVal === 'S1') {
      return { startIdx: 0, endIdx: idxS1 };
    } else if (sectorVal === 'S2') {
      return { startIdx: idxS1, endIdx: idxS2 };
    } else if (sectorVal === 'S3') {
      return { startIdx: idxS2, endIdx: n - 1 };
    }
    return { startIdx: 0, endIdx: n - 1 };
  };

  const { durA, durB, maxDur } = getSectorDurations(statsA, statsB);
  const renderTime = currentTime !== null ? currentTime : 0;

  // Update Floating Timing Overlay text
  const liveAcrA = document.getElementById('live-acronym-a');
  const liveAcrB = document.getElementById('live-acronym-b');
  const liveTimeA = document.getElementById('live-time-a');
  const liveTimeB = document.getElementById('live-time-b');
  const liveGap = document.getElementById('live-timing-gap');

  if (liveAcrA && liveAcrB) {
    liveAcrA.textContent = lapAnimation.acronymA;
    liveAcrB.textContent = lapAnimation.acronymB;
    liveAcrA.style.color = colorA;
    liveAcrB.style.color = colorB;
  }

  const elapsedA = Math.min(renderTime, durA);
  const elapsedB = Math.min(renderTime, durB);

  if (liveTimeA) liveTimeA.textContent = `${elapsedA.toFixed(2)}s`;
  if (liveTimeB) liveTimeB.textContent = `${elapsedB.toFixed(2)}s`;

  if (liveGap) {
    const diff = elapsedA - elapsedB;
    liveGap.textContent = `Gap: ${Math.abs(diff).toFixed(3)}s`;
    liveGap.style.color = diff < 0 ? colorA : (diff > 0 ? colorB : '#94a3b8');
  }

  // 1. Define canonical physical track circuit geometry (basePoints) trimmed cleanly at loop closure (Start/Finish dot)
  let basePoints = rawA.length > rawB.length ? rawA : rawB;
  const baseStats = rawA.length > rawB.length ? statsA : statsB;

  const trimToLapLoop = (pts) => {
    if (!pts || pts.length < 20) return pts;
    const startPt = pts[0];
    let bestIdx = pts.length - 1;
    let minDist = Infinity;
    const searchStart = Math.floor(pts.length * 0.75);
    for (let i = searchStart; i < pts.length; i++) {
      const dist = Math.hypot(pts[i].cx - startPt.cx, pts[i].cy - startPt.cy);
      if (dist < minDist) {
        minDist = dist;
        bestIdx = i;
      }
    }
    return pts.slice(0, bestIdx + 1);
  };

  basePoints = trimToLapLoop(basePoints);
  const { startIdx, endIdx } = getIndicesForPoints(basePoints, baseStats);

  // Generate parallel physical driving paths along canonical track geometry
  const pathA = offsetPixelPoints(basePoints, offsetAmount);
  const pathB = offsetPixelPoints(basePoints, -offsetAmount);

  if (basePoints.length >= 2) {
    // Faint overall track path
    ctx.beginPath();
    ctx.moveTo(basePoints[0].cx, basePoints[0].cy);
    basePoints.forEach(p => ctx.lineTo(p.cx, p.cy));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Highlighted active sector corridor
    if (endIdx > startIdx) {
      ctx.beginPath();
      ctx.moveTo(basePoints[startIdx].cx, basePoints[startIdx].cy);
      for (let i = startIdx; i <= endIdx; i++) {
        ctx.lineTo(basePoints[i].cx, basePoints[i].cy);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  // Draw Segment Path Helper along canonical physical sector segment
  const drawLinePath = (pts, color, dur) => {
    if (pts.length < 2 || endIdx <= startIdx) return;
    const prog = Math.max(0, Math.min(1, renderTime / (dur || 1)));
    const activeEndIdx = startIdx + Math.floor(prog * (endIdx - startIdx));

    // Active path
    if (activeEndIdx >= startIdx) {
      ctx.beginPath();
      ctx.moveTo(pts[startIdx].cx, pts[startIdx].cy);
      for (let i = startIdx; i <= activeEndIdx; i++) {
        ctx.lineTo(pts[i].cx, pts[i].cy);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Dotted future path (remaining of the selected sector)
    if (activeEndIdx < endIdx) {
      ctx.beginPath();
      ctx.moveTo(pts[activeEndIdx].cx, pts[activeEndIdx].cy);
      for (let i = activeEndIdx; i <= endIdx; i++) {
        ctx.lineTo(pts[i].cx, pts[i].cy);
      }
      ctx.strokeStyle = color + '22'; // 13% opacity
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  };

  // Draw B Racing Line
  if (pathB.length >= 2) {
    drawLinePath(pathB, colorB, durB);
  }

  // Draw A Racing Line
  if (pathA.length >= 2) {
    drawLinePath(pathA, colorA, durA);
  }

  // Helper to get car geometric position along sector segment with sub-pixel interpolation
  const getCarPos = (pts, dur) => {
    if (pts.length === 0 || endIdx <= startIdx) return null;
    const prog = Math.max(0, Math.min(1, renderTime / (dur || 1)));
    const floatIdx = startIdx + prog * (endIdx - startIdx);
    const i1 = Math.min(pts.length - 1, Math.max(0, Math.floor(floatIdx)));
    const i2 = Math.min(pts.length - 1, Math.max(0, Math.ceil(floatIdx)));
    const frac = floatIdx - i1;
    return {
      cx: pts[i1].cx + (pts[i2].cx - pts[i1].cx) * frac,
      cy: pts[i1].cy + (pts[i2].cy - pts[i1].cy) * frac
    };
  };

  // 4. Draw Animated Car Markers and Acronym Labels inside selected sector
  // Driver B
  const ptB = getCarPos(pathB, durB);
  if (ptB) {
    ctx.beginPath();
    ctx.arc(ptB.cx, ptB.cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = colorB;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(lapAnimation.acronymB, ptB.cx + 10, ptB.cy - 5);
  }

  // Driver A
  const ptA = getCarPos(pathA, durA);
  if (ptA) {
    ctx.beginPath();
    ctx.arc(ptA.cx, ptA.cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = colorA;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(lapAnimation.acronymA, ptA.cx - 24, ptA.cy + 13);
  }

  // 5. Draw Start/Finish indicator dot
  if (basePoints.length > 0) {
    const startPt = basePoints[0];
    ctx.beginPath();
    ctx.arc(startPt.cx, startPt.cy, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0a0c10';
    ctx.stroke();
  }
}

// Redraw overlay on window resize
let resizeTimeout;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    if (activeTabId === 'panel-lap-analytics') {
      if (lapAnimation.pointsA.length > 0) {
        drawTrackOverlayCanvas(
          lapAnimation.canvas,
          lapAnimation.pointsA,
          lapAnimation.pointsB,
          lapAnimation.colorA,
          lapAnimation.colorB,
          lapAnimation.currentTime || null
        );
      } else {
        updateLapAnalyticsUI();
      }
    }
  }, 150);
});

function getSectorLimits() {
  const sectorVal = document.getElementById('track-sector-range')?.value || 'FULL';
  const statsA = lapAnimation.statsA;
  const statsB = lapAnimation.statsB;
  const timeA = statsA && statsA.lapTime ? statsA.lapTime : (statsA && statsA.repLapDuration ? statsA.repLapDuration : 90);
  const timeB = statsB && statsB.lapTime ? statsB.lapTime : (statsB && statsB.repLapDuration ? statsB.repLapDuration : 90);

  let durA = timeA;
  let durB = timeB;

  if (statsA && statsA.valid && statsB && statsB.valid) {
    if (sectorVal === 'S1') {
      durA = statsA.s1;
      durB = statsB.s1;
    } else if (sectorVal === 'S2') {
      durA = statsA.s2;
      durB = statsB.s2;
    } else if (sectorVal === 'S3') {
      durA = statsA.s3 || (statsA.lapTime - statsA.s1 - statsA.s2);
      durB = statsB.s3 || (statsB.lapTime - statsB.s1 - statsB.s2);
    }
  }

  const maxSecDur = Math.max(durA, durB);
  return { startTime: 0, endTime: maxSecDur };
}

function toggleLapAnimation() {
  const playBtn = document.getElementById('track-play-btn');
  if (!playBtn || !lapAnimation.maxTime || lapAnimation.maxTime <= 0) return;

  const { startTime, endTime } = getSectorLimits();

  if (lapAnimation.active) {
    // Pause
    lapAnimation.active = false;
    if (lapAnimation.timerId) {
      clearInterval(lapAnimation.timerId);
      lapAnimation.timerId = null;
    }
    playBtn.innerHTML = '<i class="fa-solid fa-play"></i> Play';
  } else {
    // Play
    lapAnimation.active = true;
    playBtn.innerHTML = '<i class="fa-solid fa-pause"></i> Pause';

    if (lapAnimation.timerId) {
      clearInterval(lapAnimation.timerId);
      lapAnimation.timerId = null;
    }

    if (lapAnimation.currentTime < startTime || lapAnimation.currentTime >= endTime) {
      lapAnimation.currentTime = startTime;
    }

    const slider = document.getElementById('track-anim-slider');
    const timerText = document.getElementById('track-anim-time');

    const speedup = 5;
    const intervalMs = 30; 
    const dt = (intervalMs / 1000) * speedup;

    lapAnimation.timerId = setInterval(() => {
      lapAnimation.currentTime += dt;
      if (lapAnimation.currentTime >= endTime) {
        lapAnimation.currentTime = endTime;
        lapAnimation.active = false;
        clearInterval(lapAnimation.timerId);
        lapAnimation.timerId = null;
        playBtn.innerHTML = '<i class="fa-solid fa-play"></i> Play';
      }

      if (slider) {
        const range = (endTime - startTime) || 1;
        slider.value = ((lapAnimation.currentTime - startTime) / range) * 1000;
      }
      if (timerText) {
        timerText.textContent = `${lapAnimation.currentTime.toFixed(2)}s / ${endTime.toFixed(2)}s`;
      }

      if (lapAnimation.canvas && lapAnimation.pointsA && lapAnimation.pointsB) {
        drawTrackOverlayCanvas(
          lapAnimation.canvas,
          lapAnimation.pointsA,
          lapAnimation.pointsB,
          lapAnimation.colorA,
          lapAnimation.colorB,
          lapAnimation.currentTime
        );
      }
    }, intervalMs);
  }
}

function scrubLapAnimation(sliderVal) {
  if (lapAnimation.active) {
    toggleLapAnimation();
  }

  const { startTime, endTime } = getSectorLimits();
  const range = (endTime - startTime) || 1;
  lapAnimation.currentTime = startTime + (sliderVal / 1000) * range;

  const timerText = document.getElementById('track-anim-time');
  if (timerText) {
    timerText.textContent = `${lapAnimation.currentTime.toFixed(2)}s / ${endTime.toFixed(2)}s`;
  }

  if (lapAnimation.canvas && lapAnimation.pointsA && lapAnimation.pointsB) {
    drawTrackOverlayCanvas(
      lapAnimation.canvas,
      lapAnimation.pointsA,
      lapAnimation.pointsB,
      lapAnimation.colorA,
      lapAnimation.colorB,
      lapAnimation.currentTime
    );
  }
}

function stopLapAnimation() {
  lapAnimation.active = false;
  if (lapAnimation.timerId) {
    clearInterval(lapAnimation.timerId);
    lapAnimation.timerId = null;
  }
  const { startTime, endTime } = getSectorLimits();
  lapAnimation.currentTime = startTime;

  const playBtn = document.getElementById('track-play-btn');
  if (playBtn) {
    playBtn.innerHTML = '<i class="fa-solid fa-play"></i> Play';
  }

  const slider = document.getElementById('track-anim-slider');
  if (slider) {
    slider.value = 0;
  }

  const timerText = document.getElementById('track-anim-time');
  if (timerText) {
    timerText.textContent = `${lapAnimation.currentTime.toFixed(2)}s / ${endTime.toFixed(2)}s`;
  }
}

function offsetPixelPoints(pts, offsetVal) {
  if (pts.length < 2) return pts;
  const result = [];
  for (let i = 0; i < pts.length; i++) {
    let dx, dy;
    if (i === 0) {
      dx = pts[1].cx - pts[0].cx;
      dy = pts[1].cy - pts[0].cy;
    } else if (i === pts.length - 1) {
      dx = pts[i].cx - pts[i-1].cx;
      dy = pts[i].cy - pts[i-1].cy;
    } else {
      dx = pts[i+1].cx - pts[i-1].cx;
      dy = pts[i+1].cy - pts[i-1].cy;
    }
    const len = Math.sqrt(dx*dx + dy*dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    result.push({
      cx: pts[i].cx - uy * offsetVal,
      cy: pts[i].cy + ux * offsetVal,
      elapsedTime: pts[i].elapsedTime
    });
  }
  return result;
}
