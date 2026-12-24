function redirectToWix() { /* no-op on external globe */ }
async function requireLoginAndGo() { return; }
// No-op placeholders replacing custom SSO usage in front-end
async function isLoggedIn() { return false; }
async function updateAuthStatus() { /* no-op to keep UI simple */ }
async function handleCallback() { /* no-op */ }
async function logout() { window.top.location.href = 'https://www.globaleducarealliance.com'; }

// ===
// DASHBOARD / UPLOAD actions — always require login, then go Home
// ===
async function openStudentDashboard() { await requireLoginAndGo(); }
async function uploadDocument() { await requireLoginAndGo(); }

// ===
// AUTH-DEPENDENT ACTIVATION (UI visual only — still allowed for engagement)
// ===
function activateAllCubes() {
  Object.entries(countryBlocks).forEach(([country, group]) => {
    group.userData.isClickable = true;
    group.material.opacity = 1.0;
    group.material.emissiveIntensity = 1.2;
  });
  [europeSubCubes, newThailandSubCubes, canadaSubCubes, ukSubCubes, 
   usaSubCubes, indiaSubCubes, singaporeSubCubes, malaysiaSubCubes].forEach(subCubeArray => {
      subCubeArray.forEach(subCube => {
        if (subCube && subCube.userData) {
          subCube.userData.isClickable = true;
          subCube.material.opacity = 1.0;
          subCube.material.emissiveIntensity = 0.8;
        }
      });
  });
  // (unlock message is shown by onLoginUnlocked)
}

// ===
// SAFE FETCH WRAPPER - NEW ADDITION
async function safeFetch(url, options = {}) {
  try {
    let headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (window.ssoToken) {
      headers['Authorization'] = 'Bearer ' + window.ssoToken;
    }
   
    const response = await fetch(url, {
  ...options,
  headers
});


    if (!response.ok) {
      console.error(`❌ HTTP Error ${response.status}: ${response.statusText} for ${url}`);
      return null;
    }
    const data = await response.json();
    return data;

  } catch (error) {
    console.error(`❌ Network Error fetching ${url}:`, error);
    return null;
  }
}

// Info panel — fully gated behind server auth status
let authStatus = { isAuthenticated: false, user: null };
let alreadyActivated = false; // <--- ADD THIS LINE HERE
// ===
// IMPROVED FETCH AUTH STATUS WITH ERROR HANDLING
async function fetchAuthStatus() {
  const before = authStatus.isAuthenticated;
  try {
    const res = await fetch('/api/auth/status', {
      cache: 'no-store',
      headers: window.ssoToken ? { 'Authorization': 'Bearer ' + window.ssoToken } : {}
    });
    const data = res.ok ? await res.json() : {};
    authStatus = { isAuthenticated: !!data.isAuthenticated, user: data.user || null };
  } catch (e) {
    authStatus = { isAuthenticated: false, user: null };
  }
  if (!before && authStatus.isAuthenticated) onLoginUnlocked();
}

// Runs once when a logged-in Wix member is confirmed
function onLoginUnlocked() {
  if (alreadyActivated) return;
  alreadyActivated = true;
  if (typeof activateAllCubes === 'function' && Array.isArray(cubes) && cubes.length > 0) activateAllCubes();
  if (!suppressLoginSuccessMsg) showNotification(window.plannerAccess ? '🔓 Signed in: the cubes and the Student Planner are unlocked.' : '🔓 Signed in: the cubes are unlocked. Click a cube to explore and apply.', true);
}

// Locked cube → ask the Wix page to open its sign-in on this page (the embed relays NAVIGATE)
const WIX_LOGIN_FALLBACK = 'https://rajaratnams.wixsite.com/global-educare-allia/global-student-enrollment-portal?login=1';
function goToLogin() {
  if (window.parent === window) { window.open(WIX_LOGIN_FALLBACK, '_blank', 'noopener'); return; }
  try { window.parent.postMessage({ type: 'NAVIGATE', path: '/global-student-enrollment-portal?login=1' }, '*'); } catch (e) {}
}
// Short message next to where the visitor clicked
function showToastAt(x, y, text) {
  const t = document.createElement('div');
  t.className = 'lock-toast';
  t.textContent = text;
  t.style.left = Math.min(Math.max(8, x + 12), window.innerWidth - 230) + 'px';
  t.style.top = Math.max(8, y - 10) + 'px';
  document.body.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; }, 2200);
  setTimeout(() => t.remove(), 2700);
}



// --- PLACE THE NEW POSTMESSAGE LISTENER HERE --- //
// For debugging, accept all origins (remove this for production or list all trusted origins)
window.addEventListener("message", event => {
  console.log("[GLOBE] Received postMessage:", event.data); // <--- ADD THIS LINE

  // if (
  //   event.origin === "https://www.globaleducarealliance.com" && // restrict in production!
  if (
    event.data &&
    event.data.type === "SET_CUBE_COLOR" &&
    event.data.universityName
  ) {
    setCubeToAppliedState(event.data.universityName);
    showNotification(
      `Application submitted for ${event.data.universityName}! Cube updated.`, true
    );
  }
});



// ===
// ===
// AUTH STATUS POLLING - IMPROVED WITH SAFER FETCH
// ===
function startAuthStatusPolling() {
  setInterval(async () => {
    const oldStatus = authStatus.isAuthenticated;
    await fetchAuthStatus();


    // Optional: Check if user logged out, re-enable unlock for re-login
    if (oldStatus && !authStatus.isAuthenticated) {
      showNotification('Logged out successfully', false);
      alreadyActivated = false; // Allow cubes to unlock again on next login
    }
  }, 3000); // Check every 3 seconds
}


// vvvvv  PLACE THE NEW FUNCTION RIGHT HERE  vvvvv


/**
 * Periodically polls the server to check for notifications about
 * successful application submissions for the authenticated user.
 */
function startPollingForApplicationUpdates() {
    // Set an interval to check for updates (e.g., every 15 seconds)
    const pollInterval = 15000; 

    setInterval(async () => {
        // Only poll if the user is logged in
        if (!authStatus.isAuthenticated) {
            return;
        }

        try {
            // Use your existing safeFetch wrapper for authenticated requests
            const data = await safeFetch('/api/applications/notifications');
            
            // If the server sends back new notifications, process them
            if (data && data.notifications && data.notifications.length > 0) {
                
                data.notifications.forEach(notification => {
                    if (notification.universityName) {
                        // This triggers the visual change on the globe
                        setCubeToAppliedState(notification.universityName);
                    }
                });
            }
        } catch (error) {
            console.error('❌ Error during application notification polling:', error);
        }
    }, pollInterval);
}

// FINAL, POWERFUL INFO PANEL SYSTEM
function buildLinkWithToken(baseUrl) {
  if (!baseUrl || baseUrl === "#") return baseUrl;
  if (window.ssoToken && baseUrl.startsWith('/api/link/')) {
    return baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(window.ssoToken);
  }
  return baseUrl;
}

;async function showInfoPanel(data) {
  // Only need the university name from clicked cube
  const universityName = data.university;
  if (!universityName || universityName === 'Unassigned') {
    return;
  }
  // All programs for this university
  const uniData = allUniversityContent.filter(item => item && item.university === universityName);
  if (uniData.length === 0) {
    // Fallback: open whichever link is present
    const linkToOpen = data.programLink || data.applyLink;
    if (linkToOpen && linkToOpen !== '#') window.open(buildLinkWithToken(linkToOpen), '_blank');
    return;
  }
  // --- MAIN CARD ---
  const mainProgram = uniData[0];
  document.getElementById('infoPanelMainCard').innerHTML = `
    <div class="main-card-details">
      <img src="${mainProgram.logo}" alt="${mainProgram.university} Logo">
      <h3>${mainProgram.university}</h3>
    </div>
    <div class="main-card-actions">
      ${mainProgram.erasmusLink && mainProgram.erasmusLink !== '#' ? `<button class="partner-cta erasmus" onclick="window.open('${buildLinkWithToken(mainProgram.erasmusLink)}', '_blank')">Erasmus Info</button>` : ''}
    </div>
  `;
  // --- SUBCARDS ---
  const subcardsContainer = document.getElementById('infoPanelSubcards');
  subcardsContainer.innerHTML = '';
  uniData.forEach(item => {
    if (!item) return;
    const infoEnabled = item.programLink && item.programLink !== '#';
    const applyEnabled = item.applyLink && item.applyLink !== '#';
    const infoLink = buildLinkWithToken(item.programLink);
    const applyLink = buildLinkWithToken(item.applyLink);
    const subcardHTML = `
      <div class="subcard">
        <div class="subcard-info">
          <h4>${item.programName.replace(/\n/g, ' ')}</h4>
        </div>
        <div class="subcard-buttons">
          <button class="partner-cta info" ${infoEnabled ? '' : `disabled title="No info link available"`} 
                  onclick="if(${infoEnabled}) window.open('${infoLink}', '_blank')">
            University Info
          </button>
          <button class="partner-cta apply" ${applyEnabled ? '' : `disabled title="No apply link available"`} 
                  onclick="if(${applyEnabled}) window.open('${applyLink}', '_blank')">
            Apply Now
          </button>
        </div>
      </div>
    `;
    subcardsContainer.insertAdjacentHTML('beforeend', subcardHTML);
  });
  document.getElementById('infoPanelOverlay').style.display = 'flex';
}
function hideInfoPanel() {
  document.getElementById('infoPanelOverlay').style.display = 'none';
}
// This function sets up the HTML and CSS for the panel when the page loads.
function addInfoPanelStyles() {
  const style = document.createElement('style');
  // Using the same CSS you already had
  style.textContent = `
    #infoPanelOverlay { display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); z-index: 10000; justify-content: center; align-items: center; }
    .info-panel { background: black; padding: 20px; border-radius: 10px; max-width: 600px; max-height: 80vh; overflow-y: auto; }
    .partner-cta { padding: 8px 16px; margin: 5px; border: none; border-radius: 5px; background: #007bff; color: white; cursor: pointer; }
    .partner-cta.disabled { background: #ccc; cursor: not-allowed; }
    .partner-cta:hover:not(.disabled) { background: #0056b3; }
    .subcard { border: 1px solid #ddd; padding: 10px; margin: 10px 0; border-radius: 5px; display: flex; justify-content: space-between; align-items: center; }
    .subcard-info h4 { margin: 0; }
    .main-card-details { display: flex; align-items: center; margin-bottom: 15px; }
    .main-card-details img { width: 60px; height: 60px; margin-right: 15px; border-radius: 5px; }
    .main-card-details h3 { margin: 0; font-size: 24px; }
  `;
  document.head.appendChild(style);
  const overlay = document.createElement('div');
  overlay.id = 'infoPanelOverlay';
  overlay.onclick = hideInfoPanel;
  overlay.innerHTML = `
    <div class="info-panel" onclick="event.stopPropagation()">
      <div id="infoPanelMainCard"></div>
      <div id="infoPanelSubcards"></div>
      <button onclick="hideInfoPanel()" style="margin-top: 20px; padding: 10px 20px;">Close</button>
    </div>
  `;
  document.body.appendChild(overlay);
}
// This ensures the panel's HTML and CSS are ready when the page loads.
document.addEventListener('DOMContentLoaded', addInfoPanelStyles);
// ---------- If later you allow panel post-login, remove the return above and use builder below ----------
/*
const uniData = allUniversityContent.filter(item => item && item.university === data.university);
if (uniData.length === 0) {
  return;
}
const mainErasmusLink = uniData[0].erasmusLink;
document.getElementById('infoPanelMainCard').innerHTML = `
  <div class="main-card-details">
    <img src="${uniData.logo}" alt="${data.university}">
    <h3>${data.university}</h3>
  </div>
  <div class="main-card-actions">
    ${mainErasmusLink ? `<a href="${mainErasmusLink}" target="_blank" class="partner-cta erasmus">Erasmus Info</a>` : ''}
  </div>
`;
document.getElementById('infoPanelSubcards').innerHTML = '';
uniData.forEach(item => {
  if (!item) return;
  const infoEnabled = item.programLink && item.programLink !== '#';
  const applyEnabled = item.applyLink && item.applyLink !== '#';
  const subcardHTML = `
    <div class="subcard">
      <div class="subcard-info">
        <img src="${item.logo}" alt="">
        <h4>${item.programName.replace(/\n/g, ' ')}</h4>
      </div>
      <div class="subcard-buttons">
        <button class="partner-cta info" ${infoEnabled ? '' : 'disabled'} data-href="${infoEnabled ? item.programLink : ''}">University Info</button>
        <button class="partner-cta apply" ${applyEnabled ? '' : 'disabled'} data-return="/members/home">Apply Now</button>
      </div>
    </div>
  `;
  document.getElementById('infoPanelSubcards').insertAdjacentHTML('beforeend', subcardHTML);
});
const container = document.getElementById('infoPanelSubcards');
container.querySelectorAll('.partner-cta.info').forEach(btn => {
  btn.addEventListener('click', e => {
    const href = e.currentTarget.getAttribute('data-href');
    if (href) window.open(href, '_blank');
  });
});
container.querySelectorAll('.partner-cta.apply').forEach(btn => {
  btn.addEventListener('click', e => {
    goToLogin();
  });
});
document.getElementById('infoPanelOverlay').style.display = 'flex';
*/
function hideInfoPanel() {
  document.getElementById('infoPanelOverlay').style.display = 'none';
}
// Add info panel styles and HTML (kept in case you re-enable the panel)
function addInfoPanelStyles() {
  const style = document.createElement('style');
  style.textContent = `
    #infoPanelOverlay {
      display: none;
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0,0,0,0.8);
      z-index: 10000;
      justify-content: center;
      align-items: center;
    }
    .info-panel {
      background: white;
      padding: 20px;
      border-radius: 10px;
      max-width: 600px;
      max-height: 80vh;
      overflow-y: auto;
    }
    .partner-cta {
      padding: 8px 16px;
      margin: 5px;
      border: none;
      border-radius: 5px;
      background: #007bff;
      color: white;
      cursor: pointer;
    }
    .partner-cta.disabled {
      background: #ccc;
      cursor: not-allowed;
    }
    .partner-cta:hover:not(.disabled) {
      background: #0056b3;
    }
    .subcard {
      border: 1px solid #ddd;
      padding: 10px;
      margin: 10px 0;
      border-radius: 5px;
    }
    .subcard-info img {
      width: 40px;
      height: 40px;
      margin-right: 10px;
    }
    .main-card-details img {
      width: 60px;
      height: 60px;
      margin-right: 15px;
    }
    .main-card-details h3 {
  color: #111 !important;
  font-weight: bold;
}
.subcard-info h4 {
  color: #111 !important;
  font-weight: bold;
}

  `;
  document.head.appendChild(style);
  const overlay = document.createElement('div');
  overlay.id = 'infoPanelOverlay';
  overlay.onclick = hideInfoPanel;
  overlay.innerHTML = `
    <div class="info-panel" onclick="event.stopPropagation()">
      <div id="infoPanelMainCard"></div>
      <div id="infoPanelSubcards"></div>
      <button onclick="hideInfoPanel()" style="margin-top: 20px; padding: 10px 20px;">Close</button>
    </div>
  `;
  document.body.appendChild(overlay);
}
// Initialize info panel scaffolding on load (safe to keep)
document.addEventListener('DOMContentLoaded', addInfoPanelStyles);


// =======
// GLOBE WIDGET LOGIC (Client-Side UI Only) — unchanged foundation
// =======
let scene, camera, renderer, controls, globeGroup, transformControls;
let GLOBE_RADIUS = 1.0;
let isPanMode = false;
let isRotationPaused = false;
let isCubeMovementPaused = false;
let isDragging = false;
let previousMousePosition = { x: 0, y: 0 };
let europeCube, newThailandCube, canadaCube, ukCube, usaCube, indiaCube, singaporeCube, malaysiaCube;
const europeSubCubes = [], newThailandSubCubes = [], canadaSubCubes = [], ukSubCubes = [], usaSubCubes = [], indiaSubCubes = [], singaporeSubCubes = [], malaysiaSubCubes = [];
const explodedPositions = [], newThailandExplodedPositions = [], canadaExplodedPositions = [], ukExplodedPositions = [], usaExplodedPositions = [], indiaExplodedPositions = [], singaporeExplodedPositions = [], malaysiaExplodedPositions = [];
const explodedSpacing = 0.1;
let isEuropeCubeExploded = false, isNewThailandCubeExploded = false, isCanadaCubeExploded = false, isUkCubeExploded = false, isUsaCubeExploded = false, isIndiaCubeExploded = false, isSingaporeCubeExploded = false, isMalaysiaCubeExploded = false;
const neuronGroup = new THREE.Group();
const count = 150, maxRadius = 1.5, vortexCubeSize = 0.01, microGap = 0.002;
const velocities = [], cubes = [], dummyDataSet = [];
const neuralCubeMap = {};
let neuralNetworkLines;
const countryBlocks = {};
let arcPaths = [];
let countryLabels = [];
const fontLoader = new THREE.FontLoader();
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const mouseDownPos = new THREE.Vector2();
const clock = new THREE.Clock();
let countryConfigs = [];
let europeContent = [];
let newThailandContent = [];
let canadaContent = [];
let ukContent = [];
let usaContent = [];
let indiaContent = [];
let singaporeContent = [];
let malaysiaContent = [];
let allUniversityContent = [];
let countryPrograms = {};
let globalContentMap = {};
let carouselData = [];
// Find this section in your code
let isInteracting = false, hoverTimeout;
let clickedSubCube = null;
let currentlyHovered = null; 
let hoverCardHeld = false, hoverHideTimer = null, hoverCardData = null;
let hoverCard;

// Add this new line right after
let ignoreHover = false; // This will temporarily disable hover detection

let arcParticles = []; // <<--- ADD THIS LINE for arc travelers




// ====== SSO TOKEN LISTENER GOES HERE ======
window.ssoToken = null;
// (SSO_TOKEN is handled once, in the main message listener below.)



// =======
// PUBLIC DATA FETCH
// =======
async function fetchCarouselData() {
  try {
    const response = await fetch('/api/carousel/data');
    if (response.ok) {
      carouselData = await response.json();
      return true;
    }
  } catch (error) {
    carouselData = [
      { category: "UG", img: "https://static.wixstatic.com/media/d77f36_deddd99f45db4a55953835f5d3926246~mv2.png", title: "Undergraduate", text: "Bachelor-level opportunities." },
      { category: "PG", img: "https://static.wixstatic.com/media/d77f36_ae2a1e8b47514fb6b0a995be456a9eec~mv2.png", title: "Postgraduate", text: "Master's & advanced ." },
      { category: "Diploma", img: "https://static.wixstatic.com/media/d77f36_e8f60f4350304ee79afab3978a44e307~mv2.png", title: "Diploma", text: "Professional & foundation." },
      { category: "Mobility", img: "https://static.wixstatic.com/media/d77f36_1118d15eee5a45f2a609c762d077857e~mv2.png", title: "Semester Abroad", text: "Exchange & mobility." },
      { category: "Upskilling", img: "https://static.wixstatic.com/media/d77f36_d8d9655ba23f4849abba7d09ddb12092~mv2.png", title: "Upskilling", text: "Short-term training." },
      { category: "Research", img: "https://static.wixstatic.com/media/d77f36_aa9eb498381d4adc897522e38301ae6f~mv2.jpg", title: "Research", text: "Opportunities & links." }
    ];
    return false;
  }
}
async function fetchDataFromBackend() {
  try {
    const response = await fetch('/api/globe-data');
    if (response.ok) {
      const data = await response.json();
      europeContent = data.europeContent || [];
      newThailandContent = data.newThailandContent || [];
      canadaContent = data.canadaContent || [];
      ukContent = data.ukContent || [];
      usaContent = data.usaContent || [];
      indiaContent = data.indiaContent || [];
      singaporeContent = data.singaporeContent || [];
      malaysiaContent = data.malaysiaContent || [];
      countryPrograms = data.countryPrograms || {};
      countryConfigs = data.countryConfigs || [];
      globalContentMap = {
        'Europe': europeContent, 'Thailand': newThailandContent, 'Canada': canadaContent, 'UK': ukContent,
        'USA': usaContent, 'India': indiaContent, 'Singapore': singaporeContent, 'Malaysia': malaysiaContent
      };
      allUniversityContent = [
        ...europeContent, ...newThailandContent, ...canadaContent, ...ukContent,
        ...usaContent, ...indiaContent, ...singaporeContent, ...malaysiaContent
      ];
      return true;
    }
  } catch (error) {
    console.error('❌ Error fetching data:', error);
    // Fallback: minimal scaffolding
    countryConfigs = [
      {"name": "India", "lat": 22, "lon": 78, "color": 0xFF9933}, {"name": "Europe", "lat": 48.8566, "lon": 2.3522, "color": 0x0000FF},
      {"name": "UK", "lat": 53, "lon": -0.1276, "color": 0x191970}, {"name": "Singapore", "lat": 1.35, "lon": 103.8, "color": 0xff0000},
      {"name": "Malaysia", "lat": 4, "lon": 102, "color": 0x0000ff}, {"name": "Thailand", "lat": 13.7563, "lon": 100.5018, "color": 0xffcc00},
      {"name": "Canada", "lat": 56.1304, "lon": -106.3468, "color": 0xff0000}, {"name": "USA", "lat": 39.8283, "lon": -98.5795, "color": 0x003366}
    ];
    europeContent = Array(27).fill(null); newThailandContent = Array(27).fill(null); canadaContent = Array(27).fill(null);
    ukContent = Array(27).fill(null); usaContent = Array(27).fill(null); indiaContent = Array(27).fill(null);
    singaporeContent = Array(27).fill(null); malaysiaContent = Array(27).fill(null);
  }
  return false;
}

// =======
// PROGRAM FILTERING / HIGHLIGHTING (unchanged)
// =======
function getMatchingCountries(category) {
  if (!globalContentMap || Object.keys(globalContentMap).length === 0) { return []; }
  const matcherMap = {
    'ug': content => content.some(p => p && /bachelor|bba|undergraduate|bsn|degree/i.test(p.programName)),
    'pg': content => content.some(p => p && /master|mba|postgraduate|ms|msn/i.test(p.programName)),
    'mobility': content => content.some(p => p && /exchange|abroad|mobility|study/i.test(p.programName)),  
    'diploma': content => content.some(p => p && /diploma/i.test(p.programName)),
    'upskilling': content => content.some(p => p && /cyber|data|tech|ux|upskill/i.test(p.programName)),
    'research': content => content.some(p => p && /research|phd|doctor/i.test(p.programName))
  };
  const matcher = matcherMap[category.toLowerCase()] || (() => false);
  return Object.keys(globalContentMap).filter(country => matcher(globalContentMap[country]));
}
function highlightCountriesByProgram(level) {
  const matchingCountries = getMatchingCountries(level);
  Object.entries(countryBlocks).forEach(([country, group]) => {
    const isActive = matchingCountries.includes(country);
    group.material.emissiveIntensity = isActive ? 1.8 : 0.4;
    group.material.opacity = isActive ? 1.0 : 0.7;
    group.scale.setScalar(isActive ? 1.2 : 1.0);
    const labelItem = countryLabels.find(item => item.block === group);
    if (labelItem) { labelItem.label.material.color.set(isActive ? 0xffff00 : 0xffffff); }
    if (typeof TWEEN !== 'undefined' && isActive) {
      new TWEEN.Tween(group.material).to({ emissiveIntensity: 2.0 }, 300).yoyo(true).repeat(2).start();
    }
  });
}
function highlightNeuralCubesByProgram(selectedCategory) {
  const category = selectedCategory.toLowerCase();
  const matchingCountries = getMatchingCountries(category);
  Object.keys(neuralCubeMap).forEach(countryName => {
    const cube = neuralCubeMap[countryName];
    if (cube && typeof TWEEN !== 'undefined') { new TWEEN.Tween(cube.scale).to({ x: 1.0, y: 1.0, z: 1.0 }, 300).start(); }
  });
  matchingCountries.forEach(countryName => {
    const cube = neuralCubeMap[countryName];
    if (cube && typeof TWEEN !== 'undefined') { new TWEEN.Tween(cube.scale).to({ x: 1.3, y: 1.3, z: 1.3 }, 500).start(); }
  });
  cubes.forEach(cube => {
    if (cube.children && cube.children.length > 10) {
      cube.children.forEach(subCube => {
        if (!subCube.userData || !subCube.userData.programName) return;
        const prog = subCube.userData.programName.toLowerCase();
        let shouldHighlight = false;
        if (category === "ug") { shouldHighlight = /ug|undergraduate|degree|bachelor|bsn|bba|business school|academic/i.test(prog); }
        else if (category === "pg") { shouldHighlight = /pg|postgraduate|master|msc|ma|msn|mba|phd|public policy|journalism|prospectus/i.test(prog); }
        else if (category === "diploma") { shouldHighlight = /diploma/i.test(prog); }
        else if (category === "mobility") { shouldHighlight = /exchange|mobility|semester|abroad|short|global/i.test(prog); }
        else if (category === "upskilling") { shouldHighlight = /upskill|certificat|short|cyber|data|stack|design/i.test(prog); }
        else if (category === "research") { shouldHighlight = !!subCube.userData.researchLink; }
        else if (category === "language") { shouldHighlight = /lang/i.test(prog); }
        if (shouldHighlight) { subCube.material.emissiveIntensity = 1.2; subCube.material.opacity = 1.0; subCube.scale.setScalar(1.12); }
        else { subCube.material.emissiveIntensity = 0.3; subCube.material.opacity = 0.75; subCube.scale.setScalar(1.0); }
      });
    }
  });
}

// =======
// CAROUSEL
// =======
async function populateCarousel() {
  await fetchCarouselData();
  const container = document.getElementById('carouselContainer');
  if (!container) { console.log('❌ Carousel container not found'); return; }
  container.innerHTML = '';
  carouselData.forEach(item => {
    container.insertAdjacentHTML(
      'beforeend',
      `<a href="#" class="carousel-card" data-category="${item.category}">
         <img src="${item.img}" alt="${item.title}"/>
         <div class="carousel-card-content">
           <div class="carousel-card-title">${item.title}</div>
           <div class="carousel-card-text">${item.text}</div>
         </div>
       </a>`
    );
  });
  document.querySelectorAll('.carousel-card').forEach(card => {
    card.addEventListener('click', function(e) {
      e.preventDefault();
      document.querySelectorAll('.carousel-card').forEach(c => c.classList.remove('selected'));
      this.classList.add('selected');
      const category = this.dataset.category;
      highlightCountriesByProgram(category);
      highlightNeuralCubesByProgram(category);
    });
  });
  const defaultCard = document.querySelector('.carousel-card[data-category="UG"]');
  if (defaultCard) {
    defaultCard.classList.add('selected');
    setTimeout(() => { highlightCountriesByProgram('UG'); highlightNeuralCubesByProgram('UG'); }, 1000);
  }
}
function scrollCarousel(direction) {
  const container = document.getElementById('carouselContainer');
  const card = container ? container.querySelector('.carousel-card') : null;
  if (!card) return;
  const cardWidth = card.offsetWidth + 16;
  container.scrollBy({ left: direction * cardWidth, behavior: 'smooth' });
}

// =======
// ===
// CONTROL TOGGLES (Corrected and Final Version)
// ===

// This single function controls whether the user is in "rotate" or "pan" mode.
// It does NOT affect the automatic rotation.
function setInteractionMode(mode) {
  if (!controls) return;

  const rotateBtn = document.getElementById('btn-rotate');
  const panBtn = document.getElementById('btn-pan');
  const canvas = renderer.domElement;

  if (mode === 'ROTATE') {
    // Set controls to ROTATE mode
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    controls.touches.ONE = THREE.TOUCH.ROTATE;

    // Set button styles for ROTATE mode
    if (rotateBtn) rotateBtn.style.background = '#a46bfd'; // Active purple color
    if (panBtn) panBtn.style.background = 'rgba(0,0,0,0.8)'; // Inactive color
    canvas.style.cursor = 'default'; // Default cursor for rotation

  } else if (mode === 'PAN') {
    // Set controls to PAN mode
    controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    controls.touches.ONE = THREE.TOUCH.PAN;

    // Set button styles for PAN mode
    if (rotateBtn) rotateBtn.style.background = 'rgba(0,0,0,0.8)'; // Inactive color
    if (panBtn) panBtn.style.background = '#ffa500'; // Active orange color
    canvas.style.cursor = 'grab'; // "grab" cursor for panning
  }
}

// =======
// Three.js initialization
// =======
function initializeThreeJS() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.001, 1000);
  camera.position.z = 3.5;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);
  renderer.domElement.id = 'threejs-canvas';
  globeGroup = new THREE.Group();
  scene.add(globeGroup);
  globeGroup.add(neuronGroup);
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.enablePan = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.6;
  controls.minDistance = 0.01;
  controls.maxDistance = 15.0;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  transformControls = new THREE.TransformControls(camera, renderer.domElement);
  transformControls.setMode('translate');
  transformControls.addEventListener('dragging-changed', event => { if (controls) controls.enabled = !event.value; });
  transformControls.visible = false;
  scene.add(transformControls);
  scene.add(new THREE.AmbientLight(0x88ccff, 1.5));
  const pointLight = new THREE.PointLight(0xffffff, 1.5);
  pointLight.position.set(5, 5, 5);
  scene.add(pointLight);
  renderer.domElement.addEventListener('mousedown', () => { isInteracting = true; clearTimeout(hoverTimeout); if (isPanMode) renderer.domElement.style.cursor = 'grabbing'; });
  renderer.domElement.addEventListener('mouseup', () => { hoverTimeout = setTimeout(() => { isInteracting = false; }, 200); if (isPanMode) renderer.domElement.style.cursor = 'grab'; });
}
function updateCanvasSize() {
  const headerHeight = document.querySelector('.header-ui-bar')?.offsetHeight || 0;
  const footerHeight = document.querySelector('.footer-ui-bar')?.offsetHeight || 0;
  const canvas = renderer.domElement;
  const newHeight = window.innerHeight - headerHeight - footerHeight;
  canvas.style.top = `${headerHeight}px`;
  canvas.style.height = `${newHeight}px`;
  renderer.setSize(window.innerWidth, newHeight);
  camera.aspect = window.innerWidth / newHeight;
  camera.updateProjectionMatrix();
}

// UTILITIES
// UTILITIES
// =======
function getColorByData(data) {
  const baseHue = data.domain * 30 % 360;
  const lightness = 50 + data.engagement * 25;
  const saturation = 70;
  const riskShift = data.risk > 0.5 ? 0 : 120;
  const hue = (baseHue + riskShift) % 360;
  const color = new THREE.Color(`hsl(${hue}, ${saturation}%, ${lightness}%)`);
  color.multiplyScalar(data.confidence);
  return color;
}
// ===== Glass tile faces for the program cubes =====
function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function wrapLines(ctx, text, maxW, maxLines) {
  const out = [];
  String(text || '').split('\n').forEach(part => {
    let line = '';
    part.split(/\s+/).filter(Boolean).forEach(w => {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    });
    if (line) out.push(line);
  });
  if (out.length > maxLines) { out.length = maxLines; out[maxLines - 1] = out[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
  return out;
}
// Program tile: frosted glass in the country colour, thin glowing edge, logo on a light chip, clean name.
function createTexture(text, logoUrl, bgColor = '#003366') {
  const S = 512, R = 64, c = hexToRgb(bgColor);
  const canvas = document.createElement('canvas'); canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  function base() {
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, S, S);
    // Tint toward deep navy so white text stays readable on light colours (e.g. Malaysia's gold).
    const mix = (k) => `${Math.round(c.r * (1 - k) + 11 * k)},${Math.round(c.g * (1 - k) + 18 * k)},${Math.round(c.b * (1 - k) + 38 * k)}`;
    g.addColorStop(0, `rgba(${mix(0.4)},0.94)`);
    g.addColorStop(1, `rgba(${mix(0.65)},0.88)`);
    roundRectPath(ctx, 10, 10, S - 20, S - 20, R); ctx.fillStyle = g; ctx.fill();
    const sheen = ctx.createLinearGradient(0, 0, 0, S * 0.55);
    sheen.addColorStop(0, 'rgba(255,255,255,0.22)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    roundRectPath(ctx, 10, 10, S - 20, S - 20, R); ctx.fillStyle = sheen; ctx.fill();
    ctx.save(); ctx.shadowColor = `rgba(${c.r},${c.g},${c.b},1)`; ctx.shadowBlur = 18;
    roundRectPath(ctx, 14, 14, S - 28, S - 28, R - 4); ctx.lineWidth = 6;
    ctx.strokeStyle = `rgba(${Math.min(255, c.r + 90)},${Math.min(255, c.g + 90)},${Math.min(255, c.b + 90)},0.95)`; ctx.stroke(); ctx.restore();
  }
  function name(top) {
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 6;
    ctx.font = '600 46px "Segoe UI", Inter, "Helvetica Neue", Arial, sans-serif';
    const lines = wrapLines(ctx, text, S - 110, 3);
    const lh = 54, start = top + (S - top - 40 - lines.length * lh) / 2 + lh / 2;
    lines.forEach((l, i) => ctx.fillText(l, S / 2, start + i * lh));
    ctx.shadowBlur = 0;
    texture.needsUpdate = true;
  }
  base(); name(60);
  if (logoUrl) {
    const img = new Image(); img.crossOrigin = 'Anonymous'; img.src = logoUrl;
    img.onload = () => {
      base();
      const boxW = 300, boxH = 130, bx = (S - boxW) / 2, by = 56;
      roundRectPath(ctx, bx, by, boxW, boxH, 28); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
      const k = Math.min((boxW - 36) / img.width, (boxH - 28) / img.height);
      const w = img.width * k, h = img.height * k;
      try { ctx.drawImage(img, (S - w) / 2, by + (boxH - h) / 2, w, h); } catch (e) { /* tainted or broken logo */ }
      name(by + boxH + 10);
    };
  }
  return new THREE.MeshStandardMaterial({
    map: texture, transparent: true, depthWrite: false, alphaTest: 0.02,
    emissive: new THREE.Color(bgColor), emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.1
  });
}
// Empty slot: a faint ghost outline, no text.
let ghostTexture = null;
function createGhostMaterial(bgColor) {
  if (!ghostTexture) {
    const S = 256, canvas = document.createElement('canvas'); canvas.width = S; canvas.height = S;
    const ctx = canvas.getContext('2d');
    roundRectPath(ctx, 8, 8, S - 16, S - 16, 32); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,1)'; ctx.stroke();
    ghostTexture = new THREE.CanvasTexture(canvas);
  }
  return new THREE.MeshBasicMaterial({ map: ghostTexture, color: new THREE.Color(bgColor).lerp(new THREE.Color(0xffffff), 0.55), transparent: true, opacity: 0.55, depthWrite: false });
}
function setCubeToAppliedState(programOrUniName) {
  const allSubCubes = [
    ...europeSubCubes, ...newThailandSubCubes, ...canadaSubCubes, ...ukSubCubes,
    ...usaSubCubes, ...indiaSubCubes, ...singaporeSubCubes, ...malaysiaSubCubes
  ];
  let cubesToHighlight = allSubCubes.filter(
    cube =>
      cube &&
      cube.userData.university &&
      cube.userData.university.trim().toLowerCase() === programOrUniName.trim().toLowerCase()
  );
  if (cubesToHighlight.length === 0) {
    showNotification(`No cube found for "${programOrUniName}"`, false);
    return;
  }
  cubesToHighlight.forEach(targetCube => {
    let meshes = [];
    if (targetCube.isMesh) {
      meshes = [targetCube];
    } else if (targetCube.type === "Group" && targetCube.children) {
      meshes = targetCube.children.filter(child => child.isMesh);
    }
    meshes.forEach(mesh => {
      if (mesh.userData && mesh.userData.applied) return; // already shown as received
      mesh.material = createAppliedMaterial(mesh.userData && mesh.userData.programName);
      mesh.userData.applied = true;
      // Pulse the green edge for a few seconds, then hold a steady glow.
      const start = performance.now();
      const pulse = setInterval(() => {
        const k = (performance.now() - start) / 1000;
        mesh.material.emissiveIntensity = k > 4 ? 0.45 : 0.35 + Math.abs(Math.sin(k * 4)) * 0.9;
        if (k > 4) clearInterval(pulse);
      }, 60);

      // ---- Neon application plaque anchored above each mesh ----
      addSimpleApplicationPlaque(mesh, "APPLICATION RECEIVED");
    });
  });
  showNotification('Application received.', true);
}

function addSimpleApplicationPlaque(mesh, text="APPLICATION RECEIVED") {
  // Remove existing sprite(s)
  mesh.children
    .filter(child => child.isSprite)
    .forEach(sprite => mesh.remove(sprite));

  const cardWidth = 240, cardHeight = 54;
  const canvas = document.createElement('canvas');
  canvas.width = cardWidth;
  canvas.height = cardHeight;
  const ctx = canvas.getContext('2d');

  // Glow frame
  ctx.save();
  ctx.shadowColor = "#39ff8c";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#222";
  ctx.strokeStyle = "#39ff8c";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 8, cardWidth-16, cardHeight-16, 12);
  ctx.fill(); ctx.stroke();
  ctx.restore();

  // Smaller font size for better fit
  ctx.font = 'bold 15px Arial';
  ctx.fillStyle = "#39ff8c";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#39ff8c";
  ctx.shadowBlur = 6;
  ctx.fillText(text, cardWidth / 2, cardHeight / 2);

  const cardTexture = new THREE.CanvasTexture(canvas);
  const cardMaterial = new THREE.SpriteMaterial({ map: cardTexture, transparent: true });
  const cardSprite = new THREE.Sprite(cardMaterial);

  let geo = mesh.geometry?.parameters || { height: 0.08 };
  cardSprite.position.set(0, geo.height / 2 + 0.055, 0);
  cardSprite.scale.set(0.19, 0.046, 1);
  mesh.add(cardSprite);
  mesh.userData.messageCard = cardSprite;
}




// =======
// TOGGLE FUNCTION CREATION
// =======
function createToggleFunction(cubeName) {
  return function() {
    const explosionStateMap = {
      'Europe': isEuropeCubeExploded, 'Thailand': isNewThailandCubeExploded, 'Canada': isCanadaCubeExploded,
      'UK': isUkCubeExploded, 'USA': isUsaCubeExploded, 'India': isIndiaCubeExploded,
      'Singapore': isSingaporeCubeExploded, 'Malaysia': isMalaysiaCubeExploded
    };
    const setExplosionStateMap = {
      'Europe': (v) => isEuropeCubeExploded = v, 'Thailand': (v) => isNewThailandCubeExploded = v,
      'Canada': (v) => isCanadaCubeExploded = v, 'UK': (v) => isUkCubeExploded = v,
      'USA': (v) => isUsaCubeExploded = v, 'India': (v) => isIndiaCubeExploded = v,
      'Singapore': (v) => isSingaporeCubeExploded = v, 'Malaysia': (v) => isMalaysiaCubeExploded = v
    };
    const cubeMap = {
      'Europe': europeCube, 'Thailand': newThailandCube, 'Canada': canadaCube,
      'UK': ukCube, 'USA': usaCube, 'India': indiaCube, 'Singapore': singaporeCube, 'Malaysia': malaysiaCube
    };
    const subCubeMap = {
      'Europe': europeSubCubes, 'Thailand': newThailandSubCubes, 'Canada': canadaSubCubes,
      'UK': ukSubCubes, 'USA': usaSubCubes, 'India': indiaSubCubes, 'Singapore': singaporeSubCubes, 'Malaysia': malaysiaSubCubes
    };
    const explodedPosMap = {
      'Europe': explodedPositions, 'Thailand': newThailandExplodedPositions, 'Canada': canadaExplodedPositions,
      'UK': ukExplodedPositions, 'USA': usaExplodedPositions, 'India': indiaExplodedPositions,
      'Singapore': singaporeExplodedPositions, 'Malaysia': malaysiaExplodedPositions
    };
    const isExploded = explosionStateMap[cubeName];
    const setExploded = setExplosionStateMap[cubeName];
    const cube = cubeMap[cubeName];
    const subCubes = subCubeMap[cubeName];
    const explodedPos = explodedPosMap[cubeName];
    const shouldBeExploded = !isExploded;
    setExploded(shouldBeExploded);
    if (!cube) return;
    const targetPosition = new THREE.Vector3();
    if (shouldBeExploded) {
      cube.getWorldPosition(targetPosition);
      transformControls.attach(cube);
    } else {
      targetPosition.set(0, 0, 0);
      transformControls.detach();
    }
    new TWEEN.Tween(controls.target).to(targetPosition, 800).easing(TWEEN.Easing.Cubic.InOut).start();
    transformControls.visible = shouldBeExploded;
    subCubes.forEach((subCube, i) => {
      const targetPos = shouldBeExploded ? explodedPos[i] : subCube.userData.initialPosition;
      new TWEEN.Tween(subCube.position).to(targetPos, 800).easing(TWEEN.Easing.Exponential.InOut).start();
    });
  }
}
const toggleFunctionMap = {
  'Europe': createToggleFunction('Europe'), 'Thailand': createToggleFunction('Thailand'),
  'Canada': createToggleFunction('Canada'), 'UK': createToggleFunction('UK'),
  'USA': createToggleFunction('USA'), 'India': createToggleFunction('India'),
  'Singapore': createToggleFunction('Singapore'), 'Malaysia': createToggleFunction('Malaysia')
};

// =============
// == FULL CORRECTED PART 2 (with "Sticky" Hover Card)
// =============

function createNeuralCube(content, subCubeArray, explodedPositionArray, color) {
  let contentIdx = 0;
  const cubeObject = new THREE.Group();
  for (let xi = -1; xi <= 1; xi++)
    for (let yi = -1; yi <= 1; yi++)
      for (let zi = -1; zi <= 1; zi++) {
        const item = content[contentIdx];
        let material, userData;
        if (item) {
          // --- THIS IS THE REVERTED LOGIC ---
          // We are now simply using the 'color' passed into the function for all cubes.
          material = createTexture(item.programName, item.logo, color);
          userData = item;
        } else {
          material = createGhostMaterial(color);
          userData = { university: "Unassigned" };
        }
        
        const microcube = new THREE.Mesh(
          THREE.RoundedBoxGeometry
            ? new THREE.RoundedBoxGeometry(vortexCubeSize, vortexCubeSize, vortexCubeSize, 3, vortexCubeSize * 0.12)
            : new THREE.BoxGeometry(vortexCubeSize, vortexCubeSize, vortexCubeSize),
          material
        );
        const pos = new THREE.Vector3(
          xi * (vortexCubeSize + microGap),
          yi * (vortexCubeSize + microGap),
          zi * (vortexCubeSize + microGap)
        );
        microcube.position.copy(pos);
        microcube.userData = { ...userData, isSubCube: true, initialPosition: pos.clone() };
        subCubeArray.push(microcube);
        explodedPositionArray.push(new THREE.Vector3(
          xi * explodedSpacing, yi * explodedSpacing, zi * explodedSpacing
        ));
        cubeObject.add(microcube);
        contentIdx++;
      }
  return cubeObject;
}

// CORRECTED: Creates a Mesh for the membrane effect
function createNeuralNetwork() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  const material = new THREE.MeshBasicMaterial({
    color: 0x00BFFF,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.1,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  neuralNetworkLines = new THREE.Mesh(geometry, material);
  globeGroup.add(neuralNetworkLines);
}
function latLonToVector3(lat, lon, radius) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  const x = -(radius * Math.sin(phi) * Math.cos(theta));
  const z = (radius * Math.sin(phi) * Math.sin(theta));
  const y = (radius * Math.cos(phi));
  return new THREE.Vector3(x, y, z);
}
// 1. At the top of your file:
const arcRouteColors = {
  "india-europe":        0x0000ff, // Blue
  "europe-india":        0x0000ff, // Blue
  "india-canada":        0xff0033, // Red
  "canada-india":        0xff0033, // Red
  "thailand-usa":        0x39ff14, // Green
  "usa-thailand":        0x00aaff, // Pure Electric Blue
  "thailand-canada":     0x7d00ff, // Indigo
  "canada-thailand":     0xff8800, // Orange (this is the explicit orange mapping!)
  "thailand-europe":     0x7d00ff, // Indigo
  "europe-thailand":     0x7d00ff, // Indigo
  "malaysia-singapore":  0xffff00, // Yellow
  "singapore-malaysia":  0xffff00, // Yellow
  "thailand-singapore":  0xe100ff, // Violet
  "singapore-thailand":  0xe100ff, // Violet
  "india-thailand":      0x7d00ff, // Indigo
  "thailand-india":      0x00aaff, // Pure Electric Blue
  "europe-canada":       0xff8800  // Orange
  // Add new routes as needed!
};

const rainbowExtendedColors = [
  0xff0033, // Red
  0xff8800, // Orange
  0xffff00, // Yellow
  0x39ff14, // Green
  0x00cfff, // Neon Sky Blue
  0x00aaff, // Pure Electric Blue
  0x7d00ff, // Indigo
  0xe100ff  // Violet
];

// 2. Use this for scalable arc connection drawing:
const arcPairs = [
  ["Thailand", "India"],
  ["Thailand", "Europe"],
  ["Thailand", "UK"],
  ["Thailand", "Canada"],
  ["Thailand", "USA"],
  ["Thailand", "Singapore"],
  ["Thailand", "Malaysia"],
  ["India", "Europe"],
  ["India", "Canada"],
  ["India", "Thailand"],
  ["Europe", "India"],
  ["Europe", "Canada"],
  ["Europe", "Thailand"],
  ["Canada", "USA"],
  ["Canada", "Thailand"],    // <-- This triggers the explicit orange arc!
  ["USA", "Thailand"],
  ["Malaysia", "Singapore"],
  ["Singapore", "Malaysia"],
  ["Singapore", "Thailand"]
  // Add more as needed!
];

// Insert just above or alongside your arcPairs definition
const arcTrafficMeta = {
  "thailand-india":    { label: "UG", color: 0x3B82F6 },
  "thailand-europe":   { label: "PG", color: 0x8B5CF6 },
  "thailand-uk":       { label: "SE", color: 0xF59E42 },
  "thailand-canada":   { label: "SA", color: 0x22D3EE },
  "thailand-usa":      { label: "EX", color: 0xFBBF24 },
  "thailand-singapore":{ label: "UG", color: 0xFF6384 },
  "thailand-malaysia": { label: "PG", color: 0x36A2EB },
  "india-europe":      { label: "UG", color: 0xF39C12 },
  "india-canada":      { label: "UG", color: 0x349DFF },
  "india-thailand":    { label: "SA", color: 0x27AE60 },
  "europe-india":      { label: "UG", color: 0x3B82F6 },
  "europe-canada":     { label: "SA", color: 0x22D3EE },
  "europe-thailand":   { label: "PG", color: 0x8B5CF6 },
  "canada-usa":        { label: "SE", color: 0xF39C12 },
  "canada-thailand":   { label: "PG", color: 0xE67E22 },
  "usa-thailand":      { label: "PG", color: 0x2ECC71 },
  "malaysia-singapore":{ label: "SE", color: 0x36A2EB },
  "singapore-malaysia":{ label: "UG", color: 0xFF6384 },
  "singapore-thailand":{ label: "EX", color: 0xFBBF24 },
  "uk-thailand":       { label: "SE", color: 0xF59E42 },
  // ... add all remaining arcs you visualize ...
};


// 3. Your arc creation code (no changes except for how arcPairs is fed in):
function createConnectionPath(fromGroup, toGroup, arcIndex = 0) {
  const fromName = (fromGroup.userData.countryName || '').toLowerCase();
  const toName = (toGroup.userData.countryName || '').toLowerCase();
  const routeKey = `${fromName}-${toName}`;
  const color = arcRouteColors[routeKey] !== undefined
    ? arcRouteColors[routeKey]
    : rainbowExtendedColors[arcIndex % rainbowExtendedColors.length];
  const start = new THREE.Vector3(); fromGroup.getWorldPosition(start);
  const end = new THREE.Vector3(); toGroup.getWorldPosition(end);
  const globeRadius = 1.0; const arcOffset = 0.05;
  const distance = start.distanceTo(end); const arcElevation = distance * 0.4;
  const offsetStart = start.clone().normalize().multiplyScalar(globeRadius + arcOffset);
  const offsetEnd = end.clone().normalize().multiplyScalar(globeRadius + arcOffset);
  const mid = offsetStart.clone().add(offsetEnd).multiplyScalar(0.5)
    .normalize().multiplyScalar(globeRadius + arcOffset + arcElevation);
  const curve = new THREE.QuadraticBezierCurve3(offsetStart, mid, offsetEnd);
  const geometry = new THREE.TubeGeometry(curve, 64, 0.008, 24, false);
  const vertexShader = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const fragmentShader = `varying vec2 vUv; uniform float time; uniform vec3 color; void main() {
    float glow = sin(time * 2.0 + vUv.x * 10.0) * 0.5 + 0.5;
    float intensity = (1.0 - abs(vUv.y - 0.5) * 2.0) * glow;
    gl_FragColor = vec4(color, intensity * 0.8);
  }`;
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color(color) } },
    vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const path = new THREE.Mesh(geometry, material);
  path.renderOrder = 1;
  path.userData.curve = curve;
  globeGroup.add(path);
  return path;
}



// -------- Billboard label: smaller, white only --------
function createBillboardLabel(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 28;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 16px Arial';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff'; // white font
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.025, 0.011, 1); // smaller
  return sprite;
}


//    intakeLabels: array of numbers/names for each cube
function animateArcParticles(arc, fromName, toName) {
  const arcKey = `${fromName.toLowerCase()}-${toName.toLowerCase()}`;
  const meta = arcTrafficMeta[arcKey] || { label: "Arc", color: 0xffffff };
  const particleCount = 6;
  const baseSpeed = 0.8;
  for (let i = 0; i < particleCount; i++) {
    const particle = new THREE.Mesh(
      new THREE.BoxGeometry(0.009, 0.009, 0.009),
      new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: 0.95 })
    );
    // Numbered label (e.g., "UG 1", "UG 2", ...)
    const labelSprite = createBillboardLabel(`${meta.label} ${i+1}`);
    particle.add(labelSprite);
    labelSprite.position.set(0, 0.014, 0);
    particle.userData = {
      t: i / particleCount,
      speed: baseSpeed * (0.8 + Math.random() * 0.4),
      curve: arc.userData.curve
    };
    scene.add(particle);
    arcParticles.push(particle);
  }
}


// 5. Use arcPairs for all arc generation:
function drawAllConnections() {
  arcPaths = arcPairs.map(([from, to], index) => {
    const fromBlock = countryBlocks[from];
    const toBlock = countryBlocks[to];
    if (fromBlock && toBlock) return createConnectionPath(fromBlock, toBlock, index);
    return null;
  }).filter(Boolean);
  // Key: now pass from/to for meta
  arcPairs.forEach(([from, to], idx) => {
    const path = arcPaths[idx];
    if (path) animateArcParticles(path, from, to);
  });
}


// ===
// MOUSE EVENT HANDLERS
// ===
function onCanvasMouseDown(event) {
  mouseDownPos.set(event.clientX, event.clientY);
}
function closeAllExploded() {
  if (isEuropeCubeExploded) toggleFunctionMap['Europe']();
  if (isNewThailandCubeExploded) toggleFunctionMap['Thailand']();
  if (isCanadaCubeExploded) toggleFunctionMap['Canada']();
  if (isUkCubeExploded) toggleFunctionMap['UK']();
  if (isUsaCubeExploded) toggleFunctionMap['USA']();
  if (isIndiaCubeExploded) toggleFunctionMap['India']();
  if (isSingaporeCubeExploded) toggleFunctionMap['Singapore']();
  if (isMalaysiaCubeExploded) toggleFunctionMap['Malaysia']();
}
function onCanvasMouseUp(event) {
  if (transformControls.dragging) return;
  const deltaX = Math.abs(event.clientX - mouseDownPos.x);
  const deltaY = Math.abs(event.clientY - mouseDownPos.y);
  if (deltaX > 5 || deltaY > 5) return;
  if (event.target.closest('.info-panel')) return;
  
  const canvasRect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((event.clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
  mouse.y = -((event.clientY - canvasRect.top) / canvasRect.height) * 2 + 1;
  
  raycaster.setFromCamera(mouse, camera);
  const allClickableObjects = [...Object.values(countryBlocks), ...neuronGroup.children];
  const intersects = raycaster.intersectObjects(allClickableObjects, true);
  
  if (intersects.length === 0) { closeAllExploded(); return; }
  
  const clickedObject = intersects[0].object;
  if (clickedObject.userData.countryName && !authStatus.isAuthenticated) {
    showToastAt(mouseDownPos.x, mouseDownPos.y, '🔒 Sign in to unlock the cubes');
    setTimeout(goToLogin, 900);
    return;
  }
  if (clickedObject.userData.countryName) {
    const countryName = clickedObject.userData.countryName;
    const correspondingNeuralCube = neuralCubeMap[countryName];
    const toggleFunc = toggleFunctionMap[countryName];
    if (correspondingNeuralCube && toggleFunc) {
      const explosionStateMap = {
        'Europe': isEuropeCubeExploded, 'Thailand': isNewThailandCubeExploded, 'Canada': isCanadaCubeExploded,
        'UK': isUkCubeExploded, 'USA': isUsaCubeExploded, 'India': isIndiaCubeExploded,
        'Singapore': isSingaporeCubeExploded, 'Malaysia': isMalaysiaCubeExploded
      };
      const anyExploded = Object.values(explosionStateMap).some(state => state);
      closeAllExploded();
      if (typeof TWEEN !== 'undefined') {
        new TWEEN.Tween(correspondingNeuralCube.scale).to({ x: 1.5, y: 1.5, z: 1.5 }, 200).yoyo(true).repeat(1).start();
      }
      setTimeout(() => { toggleFunc(); }, anyExploded ? 810 : 400);
    }
    return;
  }
  
  let parent = clickedObject;
  let neuralName = null;
  let clickedSubCubeLocal = clickedObject.userData.isSubCube ? clickedObject : null;
  while (parent) {
    if (parent.userData.neuralName) { neuralName = parent.userData.neuralName; break; }
    parent = parent.parent;
  }
  
  const explosionStateMap = {
    'Europe': isEuropeCubeExploded, 'Thailand': isNewThailandCubeExploded, 'Canada': isCanadaCubeExploded,
    'UK': isUkCubeExploded, 'USA': isUsaCubeExploded, 'India': isIndiaCubeExploded,
    'Singapore': isSingaporeCubeExploded, 'Malaysia': isMalaysiaCubeExploded
  };
  
  if (neuralName && !authStatus.isAuthenticated) {
    // Signed out: cubes stay closed; ask to sign in
    showToastAt(mouseDownPos.x, mouseDownPos.y, '🔒 Sign in to unlock the cubes');
    setTimeout(goToLogin, 900);
    return;
  }
  if (neuralName) {
    const isExploded = explosionStateMap[neuralName];
    const toggleFunc = toggleFunctionMap[neuralName];
    if (isExploded && clickedSubCubeLocal && clickedSubCubeLocal.userData.university !== "Unassigned") {
      if (authStatus.isAuthenticated) {
        showInfoPanel(clickedSubCubeLocal.userData);
      } else {
        showToastAt(mouseDownPos.x, mouseDownPos.y, '🔒 Sign in to unlock the cubes');
        setTimeout(goToLogin, 900);
      }
    } else {
      const anyExploded = Object.values(explosionStateMap).some(state => state);
      closeAllExploded();
      setTimeout(() => toggleFunc(), anyExploded ? 810 : 0);
    }
  } else { 
    closeAllExploded(); 
  }
}
function onCanvasMouseDownPan(event) {
  mouseDownPos.set(event.clientX, event.clientY);
  if (isPanMode) {
    isDragging = true;
    previousMousePosition = { x: event.clientX, y: event.clientY };
    renderer.domElement.style.cursor = 'grabbing';
    event.preventDefault(); event.stopPropagation();
  }
}
function onCanvasMouseMovePan(event) {
  if (isPanMode && isDragging) {
    const deltaMove = { x: event.clientX - previousMousePosition.x, y: event.clientY - previousMousePosition.y };
    const panSpeed = 0.001;
    const deltaX = deltaMove.x * panSpeed;
    const deltaY = deltaMove.y * panSpeed;
    controls.target.x -= deltaX;
    controls.target.y += deltaY;
    const maxPan = 2.0;
    controls.target.x = Math.max(-maxPan, Math.min(maxPan, controls.target.x));
    controls.target.y = Math.max(-maxPan, Math.min(maxPan, controls.target.y));
    controls.update();
    previousMousePosition = { x: event.clientX, y: event.clientY };
    event.preventDefault(); event.stopPropagation();
  }
}
function onCanvasMouseUpPan(event) {
  if (isPanMode) {
    isDragging = false;
    renderer.domElement.style.cursor = isPanMode ? 'grab' : 'default';
    event.preventDefault(); event.stopPropagation();
  }
  onCanvasMouseUp(event);
}
// ===
// EVENT LISTENERS SETUP
// ===
function setupEventListeners() {
  renderer.domElement.addEventListener('mousedown', onCanvasMouseDownPan);
  renderer.domElement.addEventListener('mousemove', onCanvasMouseMovePan);
  renderer.domElement.addEventListener('mouseup', onCanvasMouseUpPan);
  renderer.domElement.addEventListener('mouseenter', () => { if (isPanMode) { renderer.domElement.style.cursor = 'grab'; } });

  // --- START: NEW MOUSE MOVE LISTENER FOR HOVER CARD ---
  window.addEventListener('mousemove', (event) => {
    // This keeps the `mouse` vector updated for the raycaster in the animate loop
    const canvasRect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
    mouse.y = -((event.clientY - canvasRect.top) / canvasRect.height) * 2 + 1;
  });
  // --- END: NEW MOUSE MOVE LISTENER ---

  const panSpeed = 0.1;
  const btnUp = document.getElementById('btn-up'); if (btnUp) { btnUp.addEventListener('click', () => { controls.target.y += panSpeed; controls.update(); }); }
  const btnDown = document.getElementById('btn-down'); if (btnDown) { btnDown.addEventListener('click', () => { controls.target.y -= panSpeed; controls.update(); }); }
  const btnLeft = document.getElementById('btn-left'); if (btnLeft) { btnLeft.addEventListener('click', () => { controls.target.x -= panSpeed; controls.update(); }); }
  const btnRight = document.getElementById('btn-right'); if (btnRight) { btnRight.addEventListener('click', () => { controls.target.x += panSpeed; controls.update(); }); }
  const btnZoomIn = document.getElementById('btn-zoom-in'); if (btnZoomIn) { btnZoomIn.addEventListener('click', () => { camera.position.multiplyScalar(0.9); controls.update(); }); }
  const btnZoomOut = document.getElementById('btn-zoom-out'); if (btnZoomOut) { btnZoomOut.addEventListener('click', () => { camera.position.multiplyScalar(1.1); controls.update(); }); }
  
  const btnRotate = document.getElementById('btn-rotate');
  if (btnRotate) { btnRotate.addEventListener('click', () => setInteractionMode('ROTATE')); }
  const btnPan = document.getElementById('btn-pan');
  if (btnPan) { btnPan.addEventListener('click', () => setInteractionMode('PAN')); }
  
  setInteractionMode('ROTATE');
  
  const pauseButton = document.getElementById("pauseButton");
  if (pauseButton) {
    pauseButton.addEventListener("click", () => {
      isRotationPaused = !isRotationPaused;
      controls.autoRotate = !isRotationPaused;
      pauseButton.textContent = isRotationPaused ? "Resume Rotation" : "Pause Rotation";
    });
  }
  
  const pauseCubesButton = document.getElementById("pauseCubesButton");
  if (pauseCubesButton) {
    pauseCubesButton.addEventListener("click", () => {
      isCubeMovementPaused = !isCubeMovementPaused;
      pauseCubesButton.textContent = isCubeMovementPaused ? "Resume Cube Motion" : "Pause Cube Motion";
    });
  }
  const toggleMeshButton = document.getElementById("toggleMeshButton");
  if (toggleMeshButton) {
    toggleMeshButton.addEventListener("click", () => {
      const wireframeMesh = globeGroup.children.find(child => child.material && child.material.wireframe);
      if (wireframeMesh) {
        wireframeMesh.visible = !wireframeMesh.visible;
        toggleMeshButton.textContent = wireframeMesh.visible ? "Hide Globe Mesh" : "Show Globe Mesh";
      }
    });
  }
  const arcToggleBtn = document.getElementById("arcToggleBtn");
  if (arcToggleBtn) {
    arcToggleBtn.addEventListener("click", () => {
      let visible = false;
      arcPaths.forEach((p, i) => { if (i === 0) { visible = !p.visible; } p.visible = visible; });
    });
  }
  const toggleNodesButton = document.getElementById('toggleNodesButton');
  if (toggleNodesButton) {
    toggleNodesButton.addEventListener('click', () => {
      const neuralNodes = cubes.filter(cube => cube.userData.isSmallNode);
      const areVisible = neuralNodes.length > 0 && neuralNodes[0].visible;
      const newVisibility = !areVisible;
      neuralNodes.forEach(node => { node.visible = newVisibility; });
      if (neuralNetworkLines) { neuralNetworkLines.visible = newVisibility; }
      toggleNodesButton.textContent = newVisibility ? "Hide Neural Nodes" : "Show Neural Nodes";
    });
  }
  const scrollLockButton = document.getElementById('scrollLockBtn');
  if (scrollLockButton) {
    function setGlobeInteraction(isInteractive) {
      if (controls) { controls.enabled = isInteractive; }
      const scrollInstruction = document.getElementById('scrollLockInstruction');
      if (isInteractive) {
        scrollLockButton.textContent = 'Unlock Scroll';
        scrollLockButton.classList.remove('unlocked');
        if (scrollInstruction) scrollInstruction.textContent = 'Globe is active.';
      } else {
        scrollLockButton.textContent = 'Lock Globe';
        scrollLockButton.classList.add('unlocked');
        if (scrollInstruction) scrollInstruction.textContent = 'Page scroll is active.';
      }
    }
    scrollLockButton.addEventListener('click', () => { setGlobeInteraction(!controls.enabled); });
  }
  document.addEventListener('keydown', (event) => {
    if (!controls) return;
    switch(event.code) {
      case 'ArrowUp': case 'KeyW': event.preventDefault(); controls.target.y += 0.1; controls.update(); break;
      case 'ArrowDown': case 'KeyS': event.preventDefault(); controls.target.y -= 0.1; controls.update(); break;
      case 'ArrowLeft': case 'KeyA': event.preventDefault(); controls.target.x -= 0.1; controls.update(); break;
      case 'ArrowRight': case 'KeyD': event.preventDefault(); controls.target.x += 0.1; controls.update(); break;
      case 'Equal': case 'NumpadAdd': event.preventDefault(); camera.position.multiplyScalar(0.9); controls.update(); break;
      case 'Minus': case 'NumpadSubtract': event.preventDefault(); camera.position.multiplyScalar(1.1); controls.update(); break;
      case 'Space': 
        event.preventDefault(); 
        if(pauseButton) pauseButton.click();
        break;
    }
  });
  window.addEventListener('resize', () => { updateCanvasSize(); });
}
// ===
// GLOBE AND CUBES CREATION
// ===
async function createGlobeAndCubes() {
  createNeuralNetwork();
  for (let i = 0; i < count; i++) {
    const r = maxRadius * Math.random();
    const theta = Math.random() * 2 * Math.PI;
    const phi = Math.acos(2 * Math.random() - 1);
    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = r * Math.sin(phi) * Math.sin(theta);
    const z = r * Math.cos(phi);
    let cubeObject;
    if (i === 0) { cubeObject = createNeuralCube(europeContent, europeSubCubes, explodedPositions, '#003366'); cubeObject.userData.neuralName = 'Europe'; europeCube = cubeObject; }
    else if (i === 1) { cubeObject = createNeuralCube(newThailandContent, newThailandSubCubes, newThailandExplodedPositions, '#A52A2A'); cubeObject.userData.neuralName = 'Thailand'; newThailandCube = cubeObject; }
    else if (i === 2) { cubeObject = createNeuralCube(canadaContent, canadaSubCubes, canadaExplodedPositions, '#006400'); cubeObject.userData.neuralName = 'Canada'; canadaCube = cubeObject; }
    else if (i === 3) { cubeObject = createNeuralCube(ukContent, ukSubCubes, ukExplodedPositions, '#483D8B'); cubeObject.userData.neuralName = 'UK'; ukCube = cubeObject; }
    else if (i === 4) { cubeObject = createNeuralCube(usaContent, usaSubCubes, usaExplodedPositions, '#B22234'); cubeObject.userData.neuralName = 'USA'; usaCube = cubeObject; }
    else if (i === 5) { cubeObject = createNeuralCube(indiaContent, indiaSubCubes, indiaExplodedPositions, '#FF9933'); cubeObject.userData.neuralName = 'India'; indiaCube = cubeObject; }
    else if (i === 6) { cubeObject = createNeuralCube(singaporeContent, singaporeSubCubes, singaporeExplodedPositions, '#EE2536'); cubeObject.userData.neuralName = 'Singapore'; singaporeCube = cubeObject; }
    else if (i === 7) { cubeObject = createNeuralCube(malaysiaContent, malaysiaSubCubes, malaysiaExplodedPositions, '#FFD700'); cubeObject.userData.neuralName = 'Malaysia'; malaysiaCube = cubeObject; }
    else {
      cubeObject = new THREE.Group();
      const data = { domain: i % 12, engagement: Math.random(), age: Math.random(), risk: Math.random(), confidence: 0.7 + Math.random() * 0.3 };
      dummyDataSet.push(data);
      const color = getColorByData(data);
      const subCubeMaterial = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 1.0 });
      const microcube = new THREE.Mesh(new THREE.BoxGeometry(vortexCubeSize, vortexCubeSize, vortexCubeSize), subCubeMaterial);
      cubeObject.add(microcube);
      cubeObject.userData.isSmallNode = true;
    }
    cubeObject.position.set(x, y, z);
    neuronGroup.add(cubeObject);
    cubes.push(cubeObject);
    velocities.push(new THREE.Vector3((Math.random() - 0.5) * 0.002, (Math.random() - 0.5) * 0.002, (Math.random() - 0.5) * 0.002));
    if (cubeObject.userData.neuralName) { neuralCubeMap[cubeObject.userData.neuralName] = cubeObject; }
  }
  new THREE.TextureLoader().load("https://static.wixstatic.com/media/d77f36_8f868995fda643a0a61562feb20eb733~mv2.jpg", (tex) => {
    const globe = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS, 64, 64), new THREE.MeshPhongMaterial({ map: tex, transparent: true, opacity: 0.28 }));
    globeGroup.add(globe);
  });
  let wireframeMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS + 0.05, 64, 64), new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: 0.12 }));
  globeGroup.add(wireframeMesh);
  fontLoader.load('https://threejs.org/examples/fonts/helvetiker_regular.typeface.json', (font) => {
    countryConfigs.forEach(config => {
      const size = 0.03;
      const blockGeometry = new THREE.BoxGeometry(size, size, size);
      const blockMaterial = new THREE.MeshStandardMaterial({ color: config.color, emissive: config.color, emissiveIntensity: 0.6, transparent: true, opacity: 0.95 });
      const blockMesh = new THREE.Mesh(blockGeometry, blockMaterial);
      blockMesh.userData.countryName = config.name;
      const position = latLonToVector3(config.lat, config.lon, 1.1);
      blockMesh.position.copy(position);
      blockMesh.lookAt(0, 0, 0);
      globeGroup.add(blockMesh);
      countryBlocks[config.name] = blockMesh;
      const lG = new THREE.TextGeometry(config.name, { font: font, size: 0.018, height: 0.0001, curveSegments: 8 });
      lG.center();
      const lM = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const lMesh = new THREE.Mesh(lG, lM);
      countryLabels.push({ label: lMesh, block: blockMesh, offset: 0.06 });
      globeGroup.add(lMesh);
    });
    drawAllConnections();
    setTimeout(() => { highlightCountriesByProgram("UG"); }, 500);
  });
}
// ===== FLOATING SCROLL BUTTON AND MASK VARIABLES =====
let scrollUnlocked = false;
let floatingBtn, scrollMask;

document.addEventListener('DOMContentLoaded', function() {
  floatingBtn = document.getElementById('floatingScrollBtn');
  scrollMask = document.getElementById('scrollMaskOverlay');

  if (!floatingBtn) { console.error("Floating scroll button not found!"); }
  if (!scrollMask) { console.error("Scroll mask overlay not found!"); }

  if (floatingBtn) {
    floatingBtn.addEventListener('click', function() {
      scrollUnlocked = !scrollUnlocked;
    });
  }
  if (scrollMask) {
    scrollMask.addEventListener('click', function() {
      scrollUnlocked = false;
    });
  }
});


// ======== ANIMATION LOOP ========
function animate() {
  requestAnimationFrame(animate);

  // --- FLOATING SCROLL MASK LOGIC (INSIDE ANIMATE!) ---
  if (scrollUnlocked) {
    if (scrollMask) scrollMask.style.display = 'block';
    if (floatingBtn) floatingBtn.textContent = 'Lock Globe';
    if (renderer && renderer.domElement) renderer.domElement.style.pointerEvents = 'none';
  } else {
    if (scrollMask) scrollMask.style.display = 'none';
    if (floatingBtn) floatingBtn.textContent = 'Unlock Scroll';
    if (renderer && renderer.domElement) renderer.domElement.style.pointerEvents = 'auto';
  }

  // --- REST OF YOUR ANIMATE CODE UNCHANGED ---
  // --- START: HOVER CARD LOGIC ---
  if (hoverCard && !authStatus.isAuthenticated) {
    // Logged out: no program preview on hover
    if (currentlyHovered) { currentlyHovered = null; }
    hoverCard.classList.add('hover-card-hidden');
  } else if (hoverCard && hoverCardHeld) {
    // pointer is on the card: keep it open and still
  } else if (hoverCard) {
    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(neuronGroup.children, true);
    let foundValidSubCube = false;
    if (intersects.length > 0) {
      const firstIntersect = intersects[0].object;
      if (firstIntersect.userData.isSubCube && firstIntersect.userData.university !== "Unassigned") {
        foundValidSubCube = true;
        clearTimeout(hoverHideTimer); hoverHideTimer = null;
        if (currentlyHovered !== firstIntersect) {
          currentlyHovered = firstIntersect;
          hoverCardData = firstIntersect.userData;
          const data = firstIntersect.userData;
          document.getElementById('hover-card-title').textContent = data.university;
          document.getElementById('hover-card-program').textContent = data.programName.replace(/\n/g, ' ');
          const infoBtn = document.getElementById('hover-card-info-btn');
          const applyBtn = document.getElementById('hover-card-apply-btn');
          infoBtn.disabled = !data.programLink || data.programLink === '#';
          applyBtn.disabled = !data.applyLink || data.applyLink === '#';
          hoverCard.classList.remove('hover-card-hidden');
        }
        // --- "STICKY" POSITIONING LOGIC ---
        if (currentlyHovered) {
          const vector = new THREE.Vector3();
          currentlyHovered.getWorldPosition(vector);
          vector.project(camera);
          const x = (vector.x * 0.5 + 0.5) * window.innerWidth;
          const y = (vector.y * -0.5 + 0.5) * window.innerHeight;
          hoverCard.style.left = `${x + 15}px`;
          hoverCard.style.top = `${y}px`;
        }
      }
    }
    if (!foundValidSubCube && currentlyHovered && !hoverHideTimer) {
      // short grace period so the pointer can travel from the cube onto the card
      hoverHideTimer = setTimeout(() => {
        hoverHideTimer = null;
        if (hoverCardHeld) return;
        currentlyHovered = null;
        hoverCard.classList.add('hover-card-hidden');
      }, 700);
    }
  }
  // --- END: HOVER CARD LOGIC ---
  const elapsedTime = clock.getElapsedTime();
  if (controls && controls.enabled) { controls.update(); }
  if (typeof TWEEN !== 'undefined') { TWEEN.update(); }
  arcPaths.forEach(path => { 
    if (path.material.isShaderMaterial) { 
      path.material.uniforms.time.value = elapsedTime; 
    } 
  });
  countryLabels.forEach(item => {
    const worldPosition = new THREE.Vector3();
    item.block.getWorldPosition(worldPosition);
    const offsetDirection = worldPosition.clone().normalize();
    const labelPosition = worldPosition.clone().add(offsetDirection.multiplyScalar(item.offset));
    item.label.position.copy(labelPosition);
    item.label.lookAt(camera.position);
  });
  const explosionStateMap = {
    'Europe': isEuropeCubeExploded, 'Thailand': isNewThailandCubeExploded, 'Canada': isCanadaCubeExploded,
    'UK': isUkCubeExploded, 'USA': isUsaCubeExploded, 'India': isIndiaCubeExploded,
    'Singapore': isSingaporeCubeExploded, 'Malaysia': isMalaysiaCubeExploded
  };
  const boundaryRadius = 1.0;
  const buffer = 0.02;
  if (!isCubeMovementPaused) {
    cubes.forEach((cube, i) => {
      const isExploded = cube.userData.neuralName && explosionStateMap[cube.userData.neuralName];
      if (!isExploded) {
        cube.position.add(velocities[i]);
        if (cube.position.length() > boundaryRadius - buffer) {
          cube.position.normalize().multiplyScalar(boundaryRadius - buffer);
          velocities[i].reflect(cube.position.clone().normalize());
        }
      }
    });
    if (neuralNetworkLines && neuralNetworkLines.visible) {
      const vertices = [];
      const maxDist = 0.6;
      const connectionsPerCube = 3;
      for (let i = 0; i < cubes.length; i++) {
        if (!cubes[i].visible || cubes[i].userData.neuralName) continue;
        let neighbors = [];
        for (let j = i + 1; j < cubes.length; j++) {
          if (!cubes[j].visible || cubes[j].userData.neuralName) continue;
          const dist = cubes[i].position.distanceTo(cubes[j].position);
          if (dist < maxDist) {
            neighbors.push({ dist: dist, cube: cubes[j] });
          }
        }
        neighbors.sort((a, b) => a.dist - b.dist);
        const closest = neighbors.slice(0, connectionsPerCube);
        if (closest.length > 1) {
          for (let k = 0; k < closest.length - 1; k++) {
            const startNode = cubes[i].position;
            const neighbor1 = closest[k].cube.position;
            const neighbor2 = closest[k + 1].cube.position;
            vertices.push(startNode.x, startNode.y, startNode.z);
            vertices.push(neighbor1.x, neighbor1.y, neighbor1.z);
            vertices.push(neighbor2.x, neighbor2.y, neighbor2.z);
          }
        }
      }
      neuralNetworkLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      neuralNetworkLines.geometry.attributes.position.needsUpdate = true;
      neuralNetworkLines.geometry.computeVertexNormals();
    }
  }
  // --- ARC PARTICLES ANIMATION BLOCK (add here!) ---
  arcParticles.forEach(particle => {
    if (!isCubeMovementPaused) {
    particle.userData.t += (particle.userData.speed || 0.2) * 0.00005;
      if (particle.userData.t > 1) particle.userData.t -= 1;
      const pos = particle.userData.curve.getPoint(particle.userData.t);
      particle.position.copy(pos);
      particle.lookAt(0, 0, 0);
    }
  });
  renderer.render(scene, camera);
}



// ===
function togglePrivacySection() {
  const privacy = document.querySelector('.privacy-assurance');
  const trust = document.querySelector('.trust-indicators');
  privacy.classList.toggle('active');
  trust.classList.toggle('active');
  if (privacy.classList.contains('active')) {
    privacy.scrollIntoView({ behavior: 'smooth' });
  }
}
// Show trust indicators after load
window.addEventListener('load', () => {
  setTimeout(() => {
    const trustElement = document.querySelector('.trust-indicators');
    if (trustElement) {
      trustElement.classList.add('active');
    }
  }, 2000);
});
// ===== Notification helpers =====
let pendingUnlockUserEmail = null;

function showNotification(message, isSuccess = true) {
  const div = document.createElement('div');
  const icon = isSuccess ? '✅' : '❌';
  const cssClass = isSuccess ? 'notification' : 'notification error';
  div.innerHTML = `<div class="${cssClass}" onclick="this.remove()">
      ${icon} ${message}
    </div>`;
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 5000);
}

// ===== SINGLE postMessage handler for all cases =====
window.addEventListener('message', (event) => {
if (event.data && event.data.type === 'SSO_TOKEN' && event.data.token) {
  window.ssoToken = event.data.token;
  window.plannerAccess = event.data.planner === true;
  { const pb = document.getElementById('plannerButton'); if (pb) pb.textContent = window.plannerAccess ? '🔓 Student Planner' : '🔒 Student Planner'; }
  fetchAuthStatus(); // <-- This updates authStatus, triggers unlock and updates UI!
  return;
}


  // FLOWS - student mobility data from Wix CMS → ticker
  if (event.data && event.data.type === 'FLOWS' && Array.isArray(event.data.items)) {
    window.flowsReceived = true;
    renderFlowTicker(event.data.items);
    if (Array.isArray(event.data.insights)) renderInsightRail(event.data.insights);
    renderMovers(event.data.items);
    return;
  }

  // SET_CUBE_COLOR - unlock cube highlight
  if (event.data && event.data.type === "SET_CUBE_COLOR" && event.data.universityName) {
    setCubeToAppliedState(event.data.universityName);
    showNotification(
      `Application submitted for ${event.data.universityName}! Cube updated.`, true
    );
    return;
  }

  // Unknown messages
  console.warn('GLOBE WIDGET received unknown or unsupported postMessage:', event.data);
});


// ===== DOMContentLoaded + app startup logic =====
let suppressLoginSuccessMsg = false;
document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  if (
    params.get('applicationSuccess') === "1" &&
    params.get('appliedUniversity')
  ) {
    suppressLoginSuccessMsg = true;
    showNotification(
      `Application submitted for ${params.get('appliedUniversity')}! Cube updated.`, true
    );
    setTimeout(() => {
      setCubeToAppliedState(params.get('appliedUniversity'));
    }, 1000);
  }

  hoverCard = document.getElementById('hover-card');
  if (hoverCard) {
    hoverCard.addEventListener('mouseenter', () => { hoverCardHeld = true; clearTimeout(hoverHideTimer); hoverHideTimer = null; });
    hoverCard.addEventListener('mouseleave', () => {
      hoverCardHeld = false;
      hoverHideTimer = setTimeout(() => { hoverHideTimer = null; currentlyHovered = null; hoverCard.classList.add('hover-card-hidden'); }, 400);
    });
    const openLink = key => { const l = hoverCardData && hoverCardData[key]; if (l && l !== '#') window.open(buildLinkWithToken(l), '_blank'); };
    document.getElementById('hover-card-info-btn').addEventListener('click', () => openLink('programLink'));
    document.getElementById('hover-card-apply-btn').addEventListener('click', () => openLink('applyLink'));
  }
  try {
    // 1. Check auth status
    await fetchAuthStatus();
    if (authStatus.isAuthenticated) {
    }
    // 2. Fetch all program/cube content data
    await fetchDataFromBackend();
    // 3. Initialize the Three.js engine and globe scene
    initializeThreeJS();
    // 4. Setup all user input/event listeners for globe controls, hover, etc.
    setupEventListeners();
    // 5. Create the globe and all university cubes
    await createGlobeAndCubes();
    // 6. Apply any pending "all cubes unlocked" logic (legacy/SSO flows)
    // 7. If login was confirmed before the cubes existed, unlock them now
    if (authStatus.isAuthenticated) {
      alreadyActivated = false;
      setTimeout(onLoginUnlocked, 500);
    }
    // 8. Populate carousel for program levels/categories
    await populateCarousel();
    // 9. Start animation/render loop
    animate();
    // 10. Begin polling for authentication status changes
    startAuthStatusPolling();
    // 11. Hook buttons for carousel nav (if present)
    const leftBtn = document.getElementById('carouselScrollLeft');
    const rightBtn = document.getElementById('carouselScrollRight');
    if (leftBtn) leftBtn.onclick = () => scrollCarousel(-1);
    if (rightBtn) rightBtn.onclick = () => scrollCarousel(1);
    // 12. Adjust canvas/globe size for UI headers/footers
    updateCanvasSize();
  } catch (error) {
    console.error('❌ Error during initialization:', error);
  }
  
});


// ===== Student-flow ticker (stock style: green ▲ growth, red ▼ decline) =====
window.flowData = [];
// Arcs for the student-flow corridors in the Wix CMS (e.g. India -> United Kingdom), so the globe
// shows the same pathways as the ticker. Only corridors whose both ends have a country cube are drawn.
const FLOW_BLOCK = { 'india': 'India', 'united kingdom': 'UK', 'uk': 'UK', 'united states': 'USA', 'usa': 'USA', 'us': 'USA',
  'canada': 'Canada', 'malaysia': 'Malaysia', 'singapore': 'Singapore', 'thailand': 'Thailand', 'europe': 'Europe' };
let flowArcsDrawn = false;
function addFlowArcs(items, tries = 0) {
  if (flowArcsDrawn || !Array.isArray(items)) return;
  if (!countryBlocks || !countryBlocks.India) { if (tries < 40) setTimeout(() => addFlowArcs(items, tries + 1), 500); return; }
  const have = new Set(arcPairs.map(([a, b]) => a + '>' + b));
  items.forEach(f => {
    const m = String(f.title || '').split(/\s*(?:→|->)\s*/);
    if (m.length !== 2) return;
    const from = FLOW_BLOCK[m[0].trim().toLowerCase()], to = FLOW_BLOCK[m[1].trim().toLowerCase()];
    if (!from || !to || from === to || have.has(from + '>' + to)) return;
    const fb = countryBlocks[from], tb = countryBlocks[to];
    if (!fb || !tb) return;
    have.add(from + '>' + to);
    const ch = Number(f.changePct);
    const key = `${from.toLowerCase()}-${to.toLowerCase()}`;
    arcTrafficMeta[key] = { label: isFinite(ch) ? `${ch >= 0 ? '+' : '−'}${Math.abs(ch).toFixed(0)}%` : 'Flow', color: isFinite(ch) && ch < 0 ? 0xff5c5c : 0x2ecc71 };
    arcRouteColors[key] = arcTrafficMeta[key].color;
    const path = createConnectionPath(fb, tb, arcPaths.length);
    arcPaths.push(path);
    animateArcParticles(path, from, to);
  });
  flowArcsDrawn = true;
}

function renderFlowTicker(items) {
  window.flowData = items;
  addFlowArcs(items);
  const bar = document.getElementById('flow-ticker');
  const track = document.getElementById('flow-track');
  if (!bar || !track || !items.length) return;
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  track.innerHTML = items.map(f => {
    const ch = Number(f.changePct);
    const dir = ch >= 0 ? 'up' : 'down';
    const arrow = ch >= 0 ? '▲' : '▼';
    const pct = isFinite(ch) ? (ch >= 0 ? '+' : '−') + Math.abs(ch).toFixed(1) + '%' : '';
    return `<span class="flow-item"><span>${esc(f.title)}</span>
      <span class="num">${Number(f.latest).toLocaleString()}</span>
      <span class="${dir}">${arrow} ${pct}</span>
      <span class="meta">${esc(f.period)}</span></span>`;
  }).join('');
  bar.hidden = false;
}


// ===== Side insight cards (country cards with 🟢 opportunity / 🟠 plan-for points) =====
function escHtml(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function safeUrl(u) { return /^https?:\/\//i.test(String(u || '')) ? String(u) : ''; }
function fmtDate(d) { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }); }

// Repo-hosted insight cards (agents update data/globe-insights.json via GitHub). ?next previews the .next file.
window.__repoInsights = false;
(async () => {
  const next = /[?&]next\b/.test(location.search);
  if (!next) return;
  try {
    const r = await fetch('/data/globe-insights.next.json', { cache: 'no-cache' });
    if (!r.ok) return;
    const pts = await r.json();
    if (!Array.isArray(pts) || !pts.length) return;
    window.__repoInsights = true;
    const go = () => renderInsightRail(pts, true);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  } catch (e) {}
})();
function renderInsightRail(points, fromRepo) {
  if (window.__repoInsights && !fromRepo) return;
  const rail = document.getElementById('insight-rail');
  const box = document.getElementById('insight-cards');
  if (!rail || !box || !points.length) return;
  const groups = [];
  points.forEach(p => {
    const key = p.country + '|' + p.card;
    let g = groups.find(x => x.key === key);
    if (!g) { g = { key, country: p.country, card: p.card, points: [] }; groups.push(g); }
    g.points.push(p);
  });
  const INSIGHTS_URL = 'https://interactive-globe-widget.web.app/insights/';
  const TAB = { canada: 'canada', uk: 'uk', 'united kingdom': 'uk', usa: 'usa', 'united states': 'usa', europe: 'europe', germany: 'europe', france: 'europe',
    malaysia: 'southeast-asia', singapore: 'southeast-asia', thailand: 'southeast-asia', vietnam: 'southeast-asia', indonesia: 'southeast-asia', philippines: 'southeast-asia', asia: 'southeast-asia',
    india: 'south-asia', bangladesh: 'south-asia', nepal: 'south-asia', pakistan: 'south-asia', 'sri lanka': 'south-asia', china: 'east-asia', japan: 'east-asia', korea: 'east-asia' };
  const tabFor = c => TAB[String(c || '').trim().toLowerCase()] || 'insights';
  box.innerHTML = `<a class="ifull" href="${INSIGHTS_URL}" target="_blank" rel="noopener">Open full REAL Engine insights ↗</a>` + groups.map(g => `
    <article class="icard">
      <div class="icard-head"><span class="icard-chip">${escHtml(g.country)}</span><span class="icard-title">${escHtml(g.card)}</span></div>
      ${g.points.map(p => {
        const url = safeUrl(p.sourceUrl);
        const when = fmtDate(p.asOf);
        return `<div class="ipoint" tabindex="0">
          <div class="ipoint-top"><span class="idot ${p.kind === 'plan' ? 'plan' : 'opportunity'}"></span><span>${escHtml(p.title)}</span></div>
          <div class="ipoint-detail">${escHtml(p.detail)}
            ${url ? `<a class="ipoint-src" href="${escHtml(url)}" target="_blank" rel="noopener">${escHtml(p.source)}${when ? ' · ' + when : ''} ↗</a>` : ''}
          </div></div>`;
      }).join('')}
      <a class="imore" href="${INSIGHTS_URL}#${tabFor(g.country)}" target="_blank" rel="noopener">More on ${escHtml(g.country)} →</a>
    </article>`).join('');
  box.querySelectorAll('.ipoint').forEach(el => {
    const t = () => el.classList.toggle('open');
    el.addEventListener('click', e => { if (e.target.closest('a')) return; t(); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } });
  });
  const btn = document.getElementById('insight-toggle');
  if (btn && !btn.dataset.bound) {
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      const mobile = window.matchMedia('(max-width:900px)').matches;
      const cls = mobile ? 'open-mobile' : 'collapsed';
      rail.classList.toggle(cls);
      const shown = mobile ? rail.classList.contains('open-mobile') : !rail.classList.contains('collapsed');
      btn.textContent = shown ? 'Insights ▾' : 'Insights ▸';
      btn.setAttribute('aria-expanded', String(shown));
    });
  }
  rail.hidden = false;
}

// ===== Top movers (biggest rise / biggest fall) =====
function renderMovers(items) {
  const box = document.getElementById('movers');
  if (!box || !items || !items.length) return;
  const valid = items.filter(f => isFinite(Number(f.changePct)));
  if (!valid.length) return;
  const up = valid.reduce((a, b) => Number(b.changePct) > Number(a.changePct) ? b : a);
  const down = valid.reduce((a, b) => Number(b.changePct) < Number(a.changePct) ? b : a);
  const card = (label, f) => {
    const ch = Number(f.changePct);
    return `<div class="mover"><div class="mover-label">${label}</div>
      <div class="mover-name">${escHtml(f.title)}</div>
      <div class="mover-val ${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '▲ +' : '▼ −'}${Math.abs(ch).toFixed(1)}%</div>
      <div class="mover-meta">${Number(f.latest).toLocaleString()} · ${escHtml(f.period)}</div></div>`;
  };
  if (document.documentElement.classList.contains('ix')) { renderRoller(box, valid); return; }
  box.innerHTML = card('Fastest growing', up) + (down !== up ? card('Biggest decline', down) : '');
  box.hidden = false;
}

// ===== Rolling stock-style card (preview ?ix): every corridor and destination, one at a time =====
let rollTimer = null;
async function renderRoller(box, flows) {
  let dest = [];
  try { dest = await fetch('/insights/data/destinations.json').then(r => r.json()); } catch (e) {}
  const list = [
    ...flows.map(f => ({ name: f.title, ch: Number(f.changePct), meta: `${Number(f.latest).toLocaleString()} · ${f.period}`, src: f.source, url: f.sourceUrl })),
    ...dest.filter(r => r.change_pct !== null && isFinite(Number(r.change_pct)))
      .map(r => ({ name: r.country + ' · all students', ch: Number(r.change_pct), meta: `${Number(r.students).toLocaleString()} · ${r.period}`, src: r.source, url: r.url }))
  ].sort((a, b) => b.ch - a.ch);
  if (!list.length) return;
  box.innerHTML = `<div class="mover roll"><div class="mover-label">Student numbers <span class="roll-pos"></span></div><div class="roll-win"><div class="roll-item"></div></div></div>`;
  box.hidden = false;
  const item = box.querySelector('.roll-item'), pos = box.querySelector('.roll-pos');
  let i = 0, paused = false;
  const show = () => {
    const r = list[i], upc = r.ch >= 0;
    item.innerHTML = `<div class="mover-name">${escHtml(r.name)}</div>
      <div class="mover-val ${upc ? 'up' : 'down'}">${upc ? '▲ +' : '▼ −'}${Math.abs(r.ch).toFixed(1)}%</div>
      <div class="mover-meta">${escHtml(r.meta)}${r.src ? ' · ' + escHtml(r.src) : ''}</div>`;
    pos.textContent = `${i + 1}/${list.length}`;
    item.classList.remove('in'); void item.offsetWidth; item.classList.add('in');
  };
  show();
  box.querySelector('.roll').addEventListener('mouseenter', () => paused = true);
  box.querySelector('.roll').addEventListener('mouseleave', () => paused = false);
  box.querySelector('.roll').addEventListener('click', () => { i = (i + 1) % list.length; show(); });
  clearInterval(rollTimer);
  rollTimer = setInterval(() => { if (!paused && !document.hidden) { i = (i + 1) % list.length; show(); } }, 3500);
  renderRegionIndex(box);
}

// ===== Destinations index by region (preview: ?ix) =====
// Latest official counts for each destination, grouped by region, rising ones in green, falling in red.
// Each figure keeps its own measure, period and source (shown on hover and tap), so they are not mixed up.
let regionIndexCache = null;
async function renderRegionIndex(box) {
  try {
    if (!regionIndexCache) {
      const rows = await fetch('/insights/data/destinations.json').then(r => r.json());
      // UK study visas (Home Office, year ending Sep 2026): reported in University World News, 29 Nov 2026
      rows.push({ country: 'UK study visas', region: 'Europe', students: 335801, period: 'YE Sep 2026', change_pct: -23,
        measure: 'Sponsored study visas granted', source: 'Home Office via University World News',
        url: 'https://www.universityworldnews.com/post-mobile.php?story=2026112904185624' });
      regionIndexCache = rows;
    }
    const order = ['Asia', 'Europe', 'Americas'];
    const by = {};
    regionIndexCache.filter(r => isFinite(Number(r.change_pct)) && r.change_pct !== null).forEach(r => { (by[r.region] = by[r.region] || []).push(r); });
    const chip = r => {
      const ch = Number(r.change_pct), upc = ch >= 0;
      const tip = `${r.measure}: ${Number(r.students).toLocaleString()} (${r.period}). Source: ${r.source}`;
      return `<a class="ix-chip ${upc ? 'up' : 'down'}" href="${escHtml(r.url)}" target="_blank" rel="noopener" title="${escHtml(tip)}">
        <span class="ix-name">${escHtml(r.country)}</span><span class="ix-val">${upc ? '▲ +' : '▼ −'}${Math.abs(ch).toFixed(1)}%</span></a>`;
    };
    const html = order.filter(g => by[g]).map(g => {
      const list = by[g].sort((a, b) => b.change_pct - a.change_pct);
      const ups = list.filter(r => r.change_pct >= 0), downs = list.filter(r => r.change_pct < 0);
      return `<div class="ix-region"><div class="ix-head">${g}<span class="ix-count"><b class="up">▲ ${ups.length}</b> <b class="down">▼ ${downs.length}</b></span></div>
        <div class="ix-row">${list.map(chip).join('')}</div></div>`;
    }).join('');
    let el = document.getElementById('region-index');
    if (!el) { el = document.createElement('div'); el.id = 'region-index'; el.className = 'mover ix'; box.appendChild(el); }
    el.innerHTML = `<div class="mover-label">International students, latest year</div>${html}<div class="ix-note">Each figure uses its country's own official count and period. Tap one for the source.</div>`;
  } catch (e) { /* the index is a nicety */ }
}


// ===== REAL Engine Admissions Advisor =====
function setupAdvisor() {
  const btn = document.getElementById('advisor-btn');
  const panel = document.getElementById('advisor-panel');
  const frame = document.getElementById('advisor-frame');
  const close = document.getElementById('advisor-close');
  if (!btn || !panel || !frame) return;
  const restore = document.getElementById('advisor-restore');
  const setMin = (on) => { panel.classList.toggle('advisor-min', on); if (restore) restore.hidden = !on; };
  const toggle = (open) => {
    if (window.__advisorHome) window.__advisorHome();
    panel.hidden = !open;
    setMin(false);
    btn.setAttribute('aria-expanded', String(open));
    if (open && !frame.src) frame.src = '/advisor/?v=20261210g';
  };
  // When matches light up, the advisor tucks away so the globe can turn and the cubes can be seen;
  // "Back to my answers" brings it back exactly as it was.
  window.__advisorMinimize = () => { if (!panel.hidden) setMin(true); };
  btn.addEventListener('click', () => toggle(panel.hidden || panel.classList.contains('advisor-min')));
  close.addEventListener('click', () => toggle(false));
  if (restore) restore.addEventListener('click', () => toggle(true));
  // The guided advisor needs no sign-in; it only tells the globe which partner cubes to light up.
  window.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data) return;
    if (e.data.type === 'ADVISOR_HIGHLIGHT' && Array.isArray(e.data.universities)) highlightAdvisorPicks(e.data.universities);
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupAdvisor); else setupAdvisor();

// Back out to the normal globe view after flying in to a match.
window.__advisorHome = () => {
  const h = highlightAdvisorPicks._home; if (!h || !controls) return;
  highlightAdvisorPicks._home = undefined;
  const t0 = controls.target.clone(), c0 = camera.position.clone();
  const dir = c0.clone().sub(h.target).normalize(), c1 = h.target.clone().add(dir.multiplyScalar(h.dist));
  const st = { k: 0 };
  const step = () => { controls.target.copy(t0.clone().lerp(h.target, st.k)); camera.position.copy(c0.clone().lerp(c1, st.k)); camera.lookAt(controls.target); };
  if (typeof TWEEN !== 'undefined') new TWEEN.Tween(st).to({ k: 1 }, 1200).easing(TWEEN.Easing.Cubic.InOut).onUpdate(step).start(); else { st.k = 1; step(); }
  if (highlightAdvisorPicks._was !== undefined) { controls.autoRotate = highlightAdvisorPicks._was; highlightAdvisorPicks._was = undefined; }
};
// The advisor's matched program cubes blink in their own colour until the next search (or "Start again").
let advisorLit = [];
function highlightAdvisorPicks(names) {
  if (advisorLit.timer) clearInterval(advisorLit.timer);
  advisorLit.forEach(({ m, i, s }) => { m.material.emissiveIntensity = i; m.scale.setScalar(s); });
  advisorLit = [];
  let wanted = (names || []).map(n => String(n).trim().toLowerCase()).filter(Boolean);
  if (!wanted.length) { window.__mxActiveCountry = null; return; } // "Start again" clears the blinking country
  // Matrix preview: every result must lead to a real cube. If none of the matched universities has a cube on the globe,
  // route the student to Malaysia (our partner programs there) rather than leaving them with nothing to open.
  let routedToMalaysia = false;
  if (document.documentElement.classList.contains('mx')) {
    const cubes = [...europeSubCubes, ...newThailandSubCubes, ...canadaSubCubes, ...ukSubCubes, ...usaSubCubes, ...indiaSubCubes, ...singaporeSubCubes, ...malaysiaSubCubes];
    const has = cubes.some(c => c && c.userData && c.userData.university && wanted.includes(c.userData.university.trim().toLowerCase()));
    if (!has) {
      wanted = [...new Set(malaysiaSubCubes.filter(c => c && c.userData && c.userData.university && c.userData.university !== 'Unassigned')
        .map(c => c.userData.university.trim().toLowerCase()))];
      routedToMalaysia = wanted.length > 0;
    }
  }
  const all = [
    ...europeSubCubes, ...newThailandSubCubes, ...canadaSubCubes, ...ukSubCubes,
    ...usaSubCubes, ...indiaSubCubes, ...singaporeSubCubes, ...malaysiaSubCubes
  ].filter(c => c && c.userData && c.userData.university && wanted.includes(c.userData.university.trim().toLowerCase()));
  const meshes = [];
  all.forEach(c => (c.isMesh ? [c] : (c.children || []).filter(ch => ch.isMesh)).forEach(m => meshes.push(m)));
  if (!meshes.length) return;
  advisorLit = meshes.map(m => ({ m, i: m.material.emissiveIntensity, s: m.scale.x }));
  const lit = advisorLit;
  let on = true;
  const tick = () => {
    if (lit !== advisorLit) { clearInterval(lit.timer); return; } // a newer search took over
    lit.forEach(({ m, i, s }) => { m.material.emissiveIntensity = on ? Math.max(2.5, i * 3) : i * 0.3; m.scale.setScalar(on ? s * 2.4 : s * 1.6); });
    on = !on;
  };
  tick();
  lit.timer = setInterval(tick, 450);
  // Swing the camera so the first match faces the viewer (the globe group itself never rotates:
  // country labels and arc particles are positioned in world space).
  try {
    // Face the matched university's country cube (university cubes float inside the globe).
    const groups = { Europe: europeSubCubes, Thailand: newThailandSubCubes, Canada: canadaSubCubes, UK: ukSubCubes, USA: usaSubCubes, India: indiaSubCubes, Singapore: singaporeSubCubes, Malaysia: malaysiaSubCubes };
    // Fly to the advisor's first-ranked match (names arrive in rank order), not whichever cube comes first in our list.
    const firstName = wanted.find(w => all.some(c => c.userData.university.trim().toLowerCase() === w));
    const firstCube = all.find(c => c.userData.university.trim().toLowerCase() === firstName) || all[0];
    const country = Object.keys(groups).find(k => groups[k].includes(firstCube));
    if (window.__advisorMinimize) window.__advisorMinimize();
    if (document.documentElement.classList.contains('mx') && country) {
      // Matrix preview: turn the globe to face the country (no fly-in), blink its outline with its cubes,
      // and let the student tap the country to lift its cubes out.
      if (window.__mxBlinkCountry) window.__mxBlinkCountry(country, wanted);
      const blk = countryBlocks[country]; const sp = new THREE.Vector3(); if (blk) blk.getWorldPosition(sp);
      const t = controls.target.clone(), r0 = camera.position.clone().sub(t), dist = r0.length();
      const d0 = r0.clone().normalize(), d1 = (sp.lengthSq() ? sp.clone().sub(t) : r0.clone()).normalize();
      d1.y = Math.max(-0.7, Math.min(0.7, d1.y)); d1.normalize();
      const qq = new THREE.Quaternion().setFromUnitVectors(d0, d1), st = { k: 0 };
      if (controls) controls.autoRotate = false;
      const endDist = Math.max(dist * 0.7, GLOBE_RADIUS * 2.1); // ease in toward the country, still outside the globe
      const step = () => { camera.position.copy(t.clone().add(d0.clone().applyQuaternion(new THREE.Quaternion().slerp(qq, st.k)).multiplyScalar(dist + (endDist - dist) * st.k))); camera.lookAt(t); };
      if (typeof TWEEN !== 'undefined') new TWEEN.Tween(st).to({ k: 1 }, 1400).easing(TWEEN.Easing.Cubic.InOut).onUpdate(step).start(); else { st.k = 1; step(); }
      showNotification(routedToMalaysia ? 'No partner cube fits every answer yet, so here are our Malaysia options. Tap the green country to see them.' : 'Your matches are glowing. Tap the green country to see its programs.', true);
      return;
    }
    if (country && typeof openCountryCube === 'function') openCountryCube(country); // open the cube so the matched programs show
    // Aim at the country's program cube itself (the middle of its university tiles), not its label on the map.
    const p = new THREE.Vector3(), v = new THREE.Vector3(); let n = 0;
    (country ? groups[country] : all).filter(Boolean).forEach(c => { c.getWorldPosition(v); p.add(v); n++; });
    if (n) p.divideScalar(n); else meshes[0].getWorldPosition(p);
    // Fly in: the camera turns to face the program cube and moves close, orbiting around it, so the blinking tiles fill the view.
    const t0 = controls && controls.target ? controls.target.clone() : new THREE.Vector3();
    if (!highlightAdvisorPicks._home) highlightAdvisorPicks._home = { target: t0.clone(), dist: camera.position.clone().sub(t0).length() };
    const out = p.clone().normalize(); if (out.lengthSq() < 1e-6) out.copy(camera.position).normalize();
    out.y = Math.max(-0.6, Math.min(0.6, out.y)); out.normalize();
    const c0 = camera.position.clone(), c1 = p.clone().add(out.multiplyScalar(0.8));
    if (controls) { const was = controls.autoRotate; controls.autoRotate = false; highlightAdvisorPicks._was = (highlightAdvisorPicks._was === undefined ? was : highlightAdvisorPicks._was); }
    const st = { k: 0 };
    const step = () => { const tt = t0.clone().lerp(p, st.k); camera.position.copy(c0.clone().lerp(c1, st.k)); if (controls) controls.target.copy(tt); camera.lookAt(tt); };
    if (typeof TWEEN !== 'undefined') new TWEEN.Tween(st).to({ k: 1 }, 1600).easing(TWEEN.Easing.Cubic.InOut).onUpdate(step).start();
    else { st.k = 1; step(); }
  } catch (e) { /* turning is a nicety */ }
  showNotification('Your matching programs are blinking. Click one to see the program.', true);
}


// ===== Clickable country shapes =====
// Our partner destinations, REAL Engine countries and main source markets are outlined on the globe.
// Clicking one opens a glass panel with the GEA partner programs there and a button to open its cube.
const GEO_SHAPES = {
  // world-atlas name -> { key: partner/cube key or null, label, kind }
  'Canada': { key: 'Canada', kind: 'partner' }, 'United States of America': { key: 'USA', label: 'USA', kind: 'partner' },
  'United Kingdom': { key: 'UK', kind: 'partner' }, 'India': { key: 'India', kind: 'partner' },
  'Malaysia': { key: 'Malaysia', kind: 'partner' }, 'Thailand': { key: 'Thailand', kind: 'partner' },
  'France': { key: 'Europe', kind: 'partner' }, 'Germany': { key: 'Europe', kind: 'partner' }, 'Italy': { key: 'Europe', kind: 'partner' },
  'Spain': { key: 'Europe', kind: 'partner' }, 'Netherlands': { key: 'Europe', kind: 'partner' }, 'Belgium': { key: 'Europe', kind: 'partner' },
  'Austria': { key: 'Europe', kind: 'partner' }, 'Switzerland': { key: 'Europe', kind: 'partner' }, 'Portugal': { key: 'Europe', kind: 'partner' },
  'Poland': { key: 'Europe', kind: 'partner' }, 'Ireland': { key: 'Europe', kind: 'partner' }, 'Czechia': { key: 'Europe', kind: 'partner' },
  'Vietnam': { key: null, kind: 'real' }, 'Indonesia': { key: null, kind: 'real' }, 'Philippines': { key: null, kind: 'real' },
  'China': { key: null, kind: 'source' }, 'Bangladesh': { key: null, kind: 'source' }, 'Nepal': { key: null, kind: 'source' },
  'Pakistan': { key: null, kind: 'source' }, 'Sri Lanka': { key: null, kind: 'source' }, 'Nigeria': { key: null, kind: 'source' },
  'Ghana': { key: null, kind: 'source' }, 'Kenya': { key: null, kind: 'source' },
};
const PARTNER_LABEL = { Europe: 'Europe', USA: 'United States', UK: 'United Kingdom' };
const shapeRegistry = []; // { name, info, rings:[[lon,lat]...], line, fill }
let hoveredShape = null;

function lonLatToVec(lon, lat, r) { return latLonToVector3(lat, lon, r); }
function ringToLine(ring, r) {
  const pts = [];
  for (let i = 0; i < ring.length; i++) {
    const [lo1, la1] = ring[i], [lo2, la2] = ring[(i + 1) % ring.length];
    if (Math.abs(lo2 - lo1) > 180) continue; // skip antimeridian jumps
    pts.push(lonLatToVec(lo1, la1, r), lonLatToVec(lo2, la2, r));
  }
  return pts;
}
function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function circleRing(lon, lat, rDeg, n = 24) {
  return Array.from({ length: n }, (_, i) => [lon + rDeg * Math.cos(2 * Math.PI * i / n), lat + rDeg * Math.sin(2 * Math.PI * i / n)]);
}

function buildCountryShapes(tries = 0) {
  if (typeof topojson === 'undefined' || !globeGroup) { if (tries < 40) setTimeout(() => buildCountryShapes(tries + 1), 500); return; }
  fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json').then(r => r.json()).then(topo => {
    const geo = topojson.feature(topo, topo.objects.countries);
    const features = geo.features.filter(f => GEO_SHAPES[f.properties.name]).map(f => ({ name: f.properties.name, geometry: f.geometry }));
    // Singapore is too small for the 110m map: use a small circle.
    features.push({ name: 'Singapore', geometry: { type: 'Polygon', coordinates: [circleRing(103.82, 1.35, 0.9)] } });
    GEO_SHAPES['Singapore'] = { key: 'Singapore', kind: 'partner' };
    features.forEach(f => {
      const info = GEO_SHAPES[f.name];
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      const rings = polys.map(p => p[0]);
      const color = info.kind === 'partner' ? 0x5ee7ff : info.kind === 'real' ? 0xa78bfa : 0xcbd5e1;
      const linePts = rings.flatMap(r => ringToLine(r, 1.004));
      const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(linePts),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: info.kind === 'source' ? 0.35 : 0.6, depthWrite: false }));
      line.raycast = () => {};
      globeGroup.add(line);
      // Soft fill shown on hover/selection.
      const fillGeoms = polys.map(p => {
        const ring = p[0].slice(0, -1);
        const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), []);
        const pos = [];
        tris.forEach(t => t.forEach(i => { const v = lonLatToVec(ring[i][0], ring[i][1], 1.006); pos.push(v.x, v.y, v.z); }));
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
      });
      const fillMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const fills = fillGeoms.map(g => { const m = new THREE.Mesh(g, fillMat); m.raycast = () => {}; globeGroup.add(m); return m; });
      shapeRegistry.push({ name: f.name, info, rings, line, fillMat, baseOpacity: line.material.opacity });
    });
  }).catch(e => console.warn('[GLOBE] country shapes unavailable', e));
}

function shapeAtPointer(clientX, clientY) {
  if (!shapeRegistry.length) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  const m = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  const rc = new THREE.Raycaster(); rc.setFromCamera(m, camera);
  const hit = rc.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(0, 0, 0), GLOBE_RADIUS), new THREE.Vector3());
  if (!hit) return null;
  const local = globeGroup.worldToLocal(hit.clone()).normalize();
  const lat = 90 - Math.acos(local.y) * 180 / Math.PI;
  let lon = Math.atan2(local.z, -local.x) * 180 / Math.PI - 180;
  if (lon < -180) lon += 360;
  return shapeRegistry.find(s => s.rings.some(r => pointInRing(lon, lat, r))) || null;
}
function setShapeState(shape, on) {
  if (!shape) return;
  shape.line.material.opacity = on ? 1 : shape.baseOpacity;
  shape.fillMat.opacity = on ? 0.22 : 0;
}
function hitsCubes(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const m = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  const rc = new THREE.Raycaster(); rc.setFromCamera(m, camera);
  return rc.intersectObjects([...Object.values(countryBlocks), ...neuronGroup.children], true).length > 0;
}

function openCountryPanel(shape) {
  const panel = document.getElementById('country-panel');
  if (!panel) return;
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const key = shape.info.key;
  const title = key ? (PARTNER_LABEL[key] || key) : shape.name;
  const lists = { Europe: europeContent, Thailand: newThailandContent, Canada: canadaContent, UK: ukContent, USA: usaContent, India: indiaContent, Singapore: singaporeContent, Malaysia: malaysiaContent };
  const rows = key ? (lists[key] || []).filter(Boolean) : [];
  const byUni = {};
  rows.forEach(r => { (byUni[r.university] = byUni[r.university] || []).push(String(r.programName || '').replace(/\s+/g, ' ').trim()); });
  const unis = Object.keys(byUni);
  let body;
  if (unis.length) {
    body = `<p class="cp-sub">${unis.length} partner universit${unis.length === 1 ? 'y' : 'ies'} · ${rows.length} program${rows.length === 1 ? '' : 's'}</p>
      <ul class="cp-list">${unis.map(u => `<li><strong>${esc(u)}</strong><span>${byUni[u].map(esc).join(' · ')}</span></li>`).join('')}</ul>
      <button class="cp-btn" id="cp-open">Open the ${esc(title)} cube</button>
      <p class="cp-note">Click a program tile to see details. Applying unlocks after you sign in.</p>`;
  } else {
    const dests = ['Canada', 'United Kingdom', 'Europe', 'United States', 'Malaysia', 'Singapore', 'Thailand', 'India'];
    body = `<p class="cp-sub">${shape.info.kind === 'real' ? 'REAL Engine country' : 'Student source market'}</p>
      <p class="cp-text">No GEA partner campuses in ${esc(shape.name)} yet. Students from ${esc(shape.name)} can apply to our partners in ${dests.join(', ')}.</p>
      <button class="cp-btn" id="cp-match">Find my study match</button>`;
  }
  panel.innerHTML = `<button class="cp-close" aria-label="Close">✕</button><h3>${esc(title)}</h3>${body}`;
  panel.hidden = false;
  panel.querySelector('.cp-close').onclick = () => { panel.hidden = true; setShapeState(selectedShape, false); selectedShape = null; };
  const open = panel.querySelector('#cp-open');
  if (open) open.onclick = () => openCountryCube(key);
  const match = panel.querySelector('#cp-match');
  if (match) match.onclick = () => { const b = document.getElementById('advisor-btn'); if (b) b.click(); };
}
function openCountryCube(key) {
  const toggle = toggleFunctionMap[key];
  const state = { Europe: isEuropeCubeExploded, Thailand: isNewThailandCubeExploded, Canada: isCanadaCubeExploded, UK: isUkCubeExploded, USA: isUsaCubeExploded, India: isIndiaCubeExploded, Singapore: isSingaporeCubeExploded, Malaysia: isMalaysiaCubeExploded };
  if (!toggle || state[key]) return;
  const anyOpen = Object.values(state).some(Boolean);
  closeAllExploded();
  setTimeout(() => toggle(), anyOpen ? 810 : 100);
}

let selectedShape = null;
function setupCountryShapes() {
  if (!renderer || !renderer.domElement) { setTimeout(setupCountryShapes, 500); return; }
  buildCountryShapes();
  const el = renderer.domElement;
  let down = null, lastMove = 0;
  // pointer events so a tap on a phone or tablet opens the country too, not only a mouse click
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', e => {
    const tol = e.pointerType === 'touch' ? 12 : 5;
    if (!down || Math.abs(e.clientX - down.x) > tol || Math.abs(e.clientY - down.y) > tol) return;
    down = null;
    if (hitsCubes(e.clientX, e.clientY)) return; // cubes keep their own click behaviour
    const s = shapeAtPointer(e.clientX, e.clientY);
    if (!s) return;
    if (selectedShape && selectedShape !== s) setShapeState(selectedShape, false);
    selectedShape = s; setShapeState(s, true);
    openCountryPanel(s);
  });
  el.addEventListener('mousemove', e => {
    const now = performance.now(); if (now - lastMove < 60) return; lastMove = now;
    const s = shapeAtPointer(e.clientX, e.clientY);
    if (s === hoveredShape) return;
    if (hoveredShape && hoveredShape !== selectedShape) setShapeState(hoveredShape, false);
    hoveredShape = s;
    if (s) setShapeState(s, true);
    el.style.cursor = s ? 'pointer' : '';
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(setupCountryShapes, 800)); else setTimeout(setupCountryShapes, 800);


// ===== Glass country boxes =====
function glassifyCountryBlocks(tries = 0) {
  const blocks = Object.values(countryBlocks || {});
  if (!blocks.length) { if (tries < 40) setTimeout(() => glassifyCountryBlocks(tries + 1), 500); return; }
  blocks.forEach(b => {
    if (b.userData.glass) return;
    b.userData.glass = true;
    const col = b.material.color.clone();
    b.material = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, transparent: true, opacity: 0.45, roughness: 0.15, metalness: 0.2, depthWrite: false });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(b.geometry), new THREE.LineBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.55), transparent: true, opacity: 0.95 }));
    edges.raycast = () => {};
    b.add(edges);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.4) }));
    core.raycast = () => {};
    b.add(core);
    b.userData.core = core;
  });
  // Gentle spin of the inner core so the boxes feel alive.
  (function spin() { blocks.forEach(b => { if (b.userData.core) { b.userData.core.rotation.x += 0.01; b.userData.core.rotation.y += 0.015; } }); requestAnimationFrame(spin); })();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(glassifyCountryBlocks, 1000)); else setTimeout(glassifyCountryBlocks, 1000);


// ===== Application received: scroll icon + glowing grid on the glass tile =====
function createAppliedMaterial(programName) {
  const S = 512, canvas = document.createElement('canvas'); canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  roundRectPath(ctx, 10, 10, S - 20, S - 20, 64);
  const g = ctx.createLinearGradient(0, 0, S, S); g.addColorStop(0, 'rgba(10,80,50,0.92)'); g.addColorStop(1, 'rgba(6,40,30,0.88)');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); roundRectPath(ctx, 10, 10, S - 20, S - 20, 64); ctx.clip();
  ctx.strokeStyle = 'rgba(57,255,140,0.18)'; ctx.lineWidth = 2;
  for (let x = 10; x < S; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); }
  for (let y = 10; y < S; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
  ctx.restore();
  ctx.save(); ctx.shadowColor = '#39ff8c'; ctx.shadowBlur = 22; roundRectPath(ctx, 14, 14, S - 28, S - 28, 60);
  ctx.lineWidth = 7; ctx.strokeStyle = '#39ff8c'; ctx.stroke(); ctx.restore();
  // Scroll / application form icon
  ctx.save(); ctx.translate(S / 2, 190); ctx.strokeStyle = '#d9ffe9'; ctx.fillStyle = 'rgba(217,255,233,0.12)'; ctx.lineWidth = 8; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-80, -90); ctx.lineTo(70, -90); ctx.quadraticCurveTo(95, -90, 95, -65); ctx.lineTo(95, 70);
  ctx.quadraticCurveTo(95, 95, 70, 95); ctx.lineTo(-80, 95); ctx.quadraticCurveTo(-55, 95, -55, 70); ctx.lineTo(-55, -65);
  ctx.quadraticCurveTo(-55, -90, -80, -90); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(-80, -65, 25, Math.PI / 2, Math.PI * 1.5, false); ctx.stroke();
  ctx.lineWidth = 6; [-50, -20, 10].forEach(y => { ctx.beginPath(); ctx.moveTo(-30, y); ctx.lineTo(70, y); ctx.stroke(); });
  ctx.beginPath(); ctx.moveTo(-20, 50); ctx.lineTo(5, 72); ctx.lineTo(60, 30); ctx.strokeStyle = '#39ff8c'; ctx.lineWidth = 10; ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 40px "Segoe UI", Inter, Arial, sans-serif'; ctx.fillText('Application', S / 2, 345); ctx.fillText('received', S / 2, 392);
  ctx.font = '500 28px "Segoe UI", Inter, Arial, sans-serif'; ctx.fillStyle = 'rgba(217,255,233,0.85)';
  ctx.fillText(wrapLines(ctx, programName || '', S - 120, 1)[0] || '', S / 2, 445);
  const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, alphaTest: 0.02, emissive: new THREE.Color(0x39ff8c), emissiveIntensity: 0.35, roughness: 0.3 });
}


// ===== Partner with us: collaboration inquiry =====
// Submissions go to the Wix backend (/_functions/partnerInquiry), which validates and stores them privately.
const PARTNER_ENDPOINT = 'https://rajaratnams.wixsite.com/global-educare-allia/_functions/partnerInquiry';
function setupPartnerInquiry() {
  const btn = document.getElementById('partner-btn'), modal = document.getElementById('partner-modal'), form = document.getElementById('partner-form');
  if (!btn || !modal || !form) return;
  const status = document.getElementById('pm-status');
  const open = () => { modal.hidden = false; status.textContent = ''; status.className = ''; const f = form.querySelector('input[name="name"]'); if (f) f.focus(); };
  const close = () => { modal.hidden = true; btn.focus(); };
  btn.addEventListener('click', open);
  if (new URLSearchParams(window.location.search).get('partner') === 'membership') {
    const msg = form.querySelector('textarea[name="message"]'); if (msg && !msg.value) msg.value = 'I would like to know more about Educator membership.';
    setTimeout(open, 600);
  }
  modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const data = { name: fd.get('name'), email: fd.get('email'), organisation: fd.get('organisation'), role: fd.get('role'), partnerType: fd.get('partnerType'), country: fd.get('country'), interests: fd.getAll('interests'), message: fd.get('message'), website: fd.get('website'), source: 'Interactive globe' };
    if (!data.name || !data.organisation || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email || '')) { status.textContent = 'Please add your name, organisation and a valid email.'; status.className = 'err'; return; }
    const submit = form.querySelector('button[type="submit"]'); submit.disabled = true; status.textContent = 'Sending…'; status.className = '';
    try {
      const r = await fetch(PARTNER_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'failed');
      form.reset(); status.textContent = 'Thank you. We\'ll reply by email soon.'; status.className = 'ok';
    } catch (err) {
      status.textContent = (err && err.message && err.message !== 'failed' && err.message !== 'Failed to fetch') ? err.message : 'Could not send right now. Please try again.'; status.className = 'err';
    } finally { submit.disabled = false; }
  });
}

// ===== Intro guide: short tours for students and partners =====
const TOURS = {
  student: [
    { sel: '.header-ui-bar', title: 'Choose a study level', text: 'Pick Undergraduate, Postgraduate, Diploma, Semester abroad and more. The globe highlights where those programs are.' },
    { sel: 'canvas', title: 'Explore the globe', text: 'Drag to spin and scroll to zoom. Outlined countries are clickable: tap one to see our partner universities there.' },
    { sel: 'canvas', title: 'Open a country cube', text: 'The glowing boxes are our partner countries. Click one and its cube opens: each glass tile is a program you can explore.' },
    { sel: '#advisor-btn', title: 'Not sure where to start?', text: 'Answer six quick questions. You get destinations that fit your budget and goals, and matching programs blink on the globe.' },
    { sel: '#flow-ticker:not([hidden]), #insight-toggle', title: 'Live insights', text: 'Student-flow numbers and REAL Engine insights, each with its source, help you compare countries.' },
    { sel: null, title: 'Ready to apply?', text: 'Sign in on our website to unlock application links on every program tile. Your applications show on the cube once they\'re received.' },
  ],
  partner: [
    { sel: 'canvas', title: 'Our network', text: 'Outlined countries show where we have partner universities and our key student source markets. Click one for the partner list.' },
    { sel: 'canvas', title: 'Program portfolios', text: 'Each country cube holds its partner programs as glass tiles. Faint outlined slots are open capacity for new programs.' },
    { sel: '#flow-ticker:not([hidden]), #insight-toggle', title: 'Market evidence', text: 'REAL Engine tracks student flows, policy and work rights with sources: the evidence we use for program mapping.' },
    { sel: '#partner-btn', title: 'Work with us', text: 'We bring institutions together and facilitate the partnership: program mapping, articulation agreements, joint programs and integration. Start here, or run a first curriculum check with our alignment tool.' },
  ],
};
function setupTour() {
  const tour = document.getElementById('tour'), ring = document.getElementById('tour-ring'), card = document.getElementById('tour-card');
  if (!tour) return;
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let steps = [], i = 0;
  const save = () => { try { localStorage.setItem('gea-tour-seen', '1'); } catch (e) {} };
  const end = () => { tour.hidden = true; save(); };
  function place() {
    const s = steps[i];
    const el = s.sel ? s.sel.split(',').map(q => document.querySelector(q.trim())).find(x => x && x.offsetParent !== null) : null;
    const vw = window.innerWidth, vh = window.innerHeight, cw = Math.min(340, vw - 32);
    if (el) {
      let r = el.getBoundingClientRect();
      if (el.tagName === 'CANVAS') { const w = Math.min(r.width, vh) * 0.55; r = { left: vw / 2 - w / 2, top: vh / 2 - w / 2 + 20, width: w, height: w }; }
      const pad = 8;
      Object.assign(ring.style, { display: 'block', left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px', borderRadius: el.tagName === 'CANVAS' ? '50%' : '14px' });
      const below = r.top + r.height + 16, above = r.top - 16;
      card.style.left = Math.max(16, Math.min(vw - cw - 16, r.left + r.width / 2 - cw / 2)) + 'px';
      card.style.top = (below + 200 < vh ? below : Math.max(16, above - card.offsetHeight)) + 'px';
    } else {
      Object.assign(ring.style, { display: 'block', left: vw / 2 + 'px', top: vh / 2 + 'px', width: '0px', height: '0px' });
      card.style.left = (vw / 2 - cw / 2) + 'px'; card.style.top = (vh / 2 - 90) + 'px';
    }
  }
  function show() {
    const s = steps[i], last = i === steps.length - 1;
    card.innerHTML = `<div class="tour-step">${i + 1} of ${steps.length}</div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
      <div class="tour-actions">${i ? '<button data-act="back">Back</button>' : ''}<button class="primary" data-act="next">${last ? 'Done' : 'Next'}</button><button class="tour-skip" data-act="skip">Skip</button></div>`;
    place();
    requestAnimationFrame(place);
    const nextBtn = card.querySelector('[data-act="next"]'); if (nextBtn) nextBtn.focus();
  }
  function start(kind) { steps = TOURS[kind]; i = 0; show(); }
  function welcome() {
    tour.hidden = false;
    ring.style.display = 'none';
    const cw = Math.min(340, window.innerWidth - 32);
    card.style.left = (window.innerWidth / 2 - cw / 2) + 'px'; card.style.top = (window.innerHeight / 2 - 110) + 'px';
    card.innerHTML = `<h3>Welcome to the Global Educare Alliance globe</h3><p>A quick look at what you can do here. Who are you?</p>
      <div class="tour-actions"><button class="primary" data-act="student">I'm a student</button><button class="primary" data-act="partner">I'm a partner</button><button class="tour-skip" data-act="skip">Skip</button></div>`;
  }
  card.addEventListener('click', e => {
    const act = e.target.closest('button') && e.target.closest('button').dataset.act;
    if (!act) return;
    if (act === 'skip') return end();
    if (act === 'student' || act === 'partner') return start(act);
    if (act === 'back') { i = Math.max(0, i - 1); return show(); }
    if (act === 'next') { if (i === steps.length - 1) { end(); if (steps === TOURS.partner) { const b = document.getElementById('partner-btn'); if (b) b.click(); } return; } i++; return show(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !tour.hidden) end(); });
  window.addEventListener('resize', () => { if (!tour.hidden && steps.length && ring.style.display !== 'none') place(); });
  const help = document.getElementById('tour-btn'); if (help) help.addEventListener('click', welcome);
  let seen = false; try { seen = localStorage.getItem('gea-tour-seen') === '1'; } catch (e) {}
  if (!seen) setTimeout(welcome, 2500);
}
function setupGuideAndPartner() { setupPartnerInquiry(); setupTour(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupGuideAndPartner); else setupGuideAndPartner();


// ===== Tell the Wix page the globe is ready, so it sends flows, insights and the login token =====
(function announceReady() {
  const send = () => { try { window.parent.postMessage({ type: 'GLOBE_READY' }, '*'); } catch (e) {} };
  const go = () => { send(); setTimeout(send, 3000); };
  if (document.readyState === 'complete') setTimeout(go, 500); else window.addEventListener('load', () => setTimeout(go, 500));
})();


// ===== Standalone: load the ticker and insight cards straight from the Wix feed =====
// On the Wix page the data arrives by postMessage; opened on its own, the globe fetches it.
setTimeout(async () => {
  if (window.flowsReceived) return;
  try {
    const r = await fetch('https://rajaratnams.wixsite.com/global-educare-allia/_functions/globeFeed');
    if (!r.ok || window.flowsReceived) return;
    const d = await r.json();
    if (!Array.isArray(d.items)) return;
    window.flowsReceived = true;
    renderFlowTicker(d.items);
    if (Array.isArray(d.insights)) renderInsightRail(d.insights);
    renderMovers(d.items);
  } catch (e) { /* the Wix page will send the data when embedded */ }
}, 4000);


// ===== Student Planner button (test): Wix opens the planner for approved testers =====
(function () {
  const btn = document.getElementById('plannerButton');
  if (!btn) return;
  const WIX_PLANNER = 'https://rajaratnams.wixsite.com/global-educare-allia/global-student-enrollment-portal?planner=1';
  btn.addEventListener('click', () => {
    if (window.parent === window) { window.open(WIX_PLANNER, '_blank', 'noopener'); return; }
    const label = window.plannerAccess ? '🔓 Student Planner' : '🔒 Student Planner';
    btn.textContent = window.plannerAccess ? '⏳ Opening planner…' : window.ssoToken ? '🔒 Testers only for now' : '🔒 Sign in to unlock';
    clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = label; }, 4000);
    if (window.ssoToken && !window.plannerAccess) return; // signed in but not a tester: stay put
    // The Wix embed only relays NAVIGATE; the page code turns this path into the planner hand-off.
    try { window.parent.postMessage({ type: 'NAVIGATE', path: '/global-student-enrollment-portal?planner=1' }, '*'); } catch (e) {}
  });
})();

// ===== Mobile layout v2 (preview with ?m2): Controls button, and one row under the category cards =====
document.addEventListener('DOMContentLoaded', function () {
  if (!document.documentElement.classList.contains('m2')) return;
  const btn = document.getElementById('ctrl-btn');
  if (btn) btn.addEventListener('click', () => {
    const on = document.body.classList.toggle('m2-ctrl');
    btn.setAttribute('aria-expanded', String(on));
  });
  const setRow = () => {
    const h = document.querySelector('.header-ui-bar');
    const b = h ? h.getBoundingClientRect().bottom : 120;
    document.documentElement.style.setProperty('--m2-row', Math.round(b + 8) + 'px');
  };
  addEventListener('resize', setRow); setRow(); setTimeout(setRow, 1500);
  // Phones held sideways: zoom the camera in so the globe fills the short screen instead of shrinking
  const fitGlobe = () => {
    if (typeof camera === 'undefined' || !camera) return;
    const land = innerHeight < 500 && innerWidth > innerHeight;
    const z = land ? 1.55 : 1;
    if (camera.zoom !== z) { camera.zoom = z; camera.updateProjectionMatrix(); }
  };
  addEventListener('resize', fitGlobe); setTimeout(fitGlobe, 800); setTimeout(fitGlobe, 3000);
});
