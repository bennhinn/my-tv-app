// The radio player. Stations come from Radio Browser (radio-browser.info), a free
// community directory that tests every link daily. If it can't be reached, the
// saved list in stations.js is used instead.
var Radio = (function () {
  'use strict';

  var LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, OK = 13;
  var COLUMNS = 4, VISIBLE_ROWS = 3;
  var CONNECT_SECONDS = 12;

  // Plain http is the last resort for older TVs that reject newer https certificates.
  var SERVERS = ['https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info',
    'http://de1.api.radio-browser.info'];
  var QUERY = '/json/stations/bycountrycodeexact/KE?hidebroken=true&order=clickcount&reverse=true&limit=200';

  var audio = new Audio();
  var stations = [];
  var focused = 0;
  var topRow = 0;
  var hasMoved = false;     // has the viewer moved around the list yet?

  var current = null;       // the station that is on, or null
  var links = [];           // links left to try for it
  var hasPlayed = false;    // has it made any sound since it was chosen?
  var connectTimer = null;
  var directoryFailed = false;
  var onChange = function () {};

  function el(id) { return document.getElementById(id); }

  // ---- Station list ----
  function sameName(name) {
    return name.toLowerCase()
      .replace(/\d+\.\d+/g, ' ')
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/\b(fm|am|radio|kenya|nairobi|live|online|the)\b/g, ' ')
      .replace(/[^a-z0-9]/g, '') || name.toLowerCase();
  }

  function isOn(station) {
    return !!current && !!station && sameName(station.name) === sameName(current.name);
  }

  function addLink(list, link) {
    if (link && list.indexOf(link) === -1) { list.push(link); }
  }

  // "url_resolved" can hold a temporary address, so the station's own link goes first
  // unless it is a playlist file, which the TV can't play.
  function linksFor(entry) {
    var list = [];
    if (entry.hls) {
      // This host offers the same station as a plain stream, which more TVs can play.
      if (/streamguys1\.com\/[^\/]+\/playlist\.m3u8$/.test(entry.url)) {
        addLink(list, entry.url.replace('/playlist.m3u8', ''));
      }
      if (audio.canPlayType('application/vnd.apple.mpegurl')) { addLink(list, entry.url); }
      return list;
    }
    if (!/\.(m3u|pls|asx|xspf)(\?|$)/i.test(entry.url)) { addLink(list, entry.url); }
    addLink(list, entry.url_resolved);
    return list;
  }

  function fromDirectory(entries) {
    var byName = {}, list = [];
    entries.forEach(function (entry) {
      var name = (entry.name || '').replace(/\s+/g, ' ').trim();
      var key = sameName(name);
      var entryLinks = linksFor(entry);
      if (!name || !entryLinks.length || HIDDEN_STATIONS.indexOf(name) !== -1) { return; }
      if (!byName.hasOwnProperty(key)) {
        byName[key] = { name: name, links: [] };
        list.push(byName[key]);
      }
      // The same station is often listed twice. Its other links become spares.
      entryLinks.forEach(function (link) { addLink(byName[key].links, link); });
    });
    return list;
  }

  // Stations in stations.js always come first, in that order and with those names. They get
  // fresh links from the directory, and keep their saved ones in case it doesn't list them.
  function favouritesFirst(list) {
    var others = list.slice();
    var favourites = STATIONS.map(function (saved) {
      var station = { name: saved.name, links: [] };
      others = others.filter(function (listed) {
        if (sameName(listed.name) !== sameName(saved.name)) { return true; }
        station.links = listed.links.slice();
        return false;
      });
      saved.links.forEach(function (link) { addLink(station.links, link); });
      return station;
    });
    return favourites.concat(others);
  }

  function download(server) {
    if (server >= SERVERS.length) {
      directoryFailed = true;
      if (!current) { say(prompt()); }
      return;
    }
    var request = new XMLHttpRequest();
    var next = function () { download(server + 1); };
    request.open('GET', SERVERS[server] + QUERY);
    request.timeout = 15000;
    request.onerror = next;
    request.ontimeout = next;
    request.onload = function () {
      var list;
      try { list = fromDirectory(JSON.parse(request.responseText)); } catch (e) { list = []; }
      if (list.length) {
        setStations(favouritesFirst(list));
        if (!current) { say(prompt()); }
      } else { next(); }
    };
    request.send();
  }

  function setStations(list) {
    var keep = hasMoved && stations[focused] ? stations[focused].name : lastStation();
    stations = list;
    focused = 0;
    stations.forEach(function (station, index) {
      if (keep && sameName(station.name) === sameName(keep)) { focused = index; }
    });
    drawStations();
  }

  function lastStation() {
    try { return localStorage.getItem('my-tv-station'); } catch (e) { return null; }
  }

  // ---- Drawing ----
  function drawStations() {
    var grid = el('stations');
    grid.innerHTML = '';
    stations.forEach(function (station) {
      var cell = document.createElement('div');
      var tile = document.createElement('div');
      cell.className = 'cell';
      tile.textContent = station.name;
      cell.appendChild(tile);
      grid.appendChild(cell);
    });
    refresh();
  }

  function refresh() {
    var cells = el('stations').children;
    var row = Math.floor(focused / COLUMNS);
    var i;
    for (i = 0; i < cells.length; i += 1) {
      cells[i].firstChild.className = 'tile station' +
        (i === focused ? ' focused' : '') + (isOn(stations[i]) ? ' playing' : '');
    }
    if (row < topRow) { topRow = row; }
    if (row >= topRow + VISIBLE_ROWS) { topRow = row - VISIBLE_ROWS + 1; }
    if (cells.length) {
      el('stations').style.transform = 'translateY(-' + (topRow * cells[0].offsetHeight) + 'px)';
    }
    el('station-count').textContent = stations.length ? (focused + 1) + ' of ' + stations.length : '';
  }

  function prompt() {
    if (stations.length) { return 'Choose a station and press OK'; }
    return directoryFailed ? 'Can\u2019t load the stations. Check the TV\u2019s internet connection.'
      : 'Loading stations\u2026';
  }

  function say(text) {
    el('radio-status').textContent = text;
    onChange();
  }

  // ---- Playing ----
  function play(station) {
    current = station;
    hasPlayed = false;
    links = station.links.slice();
    // If an https link fails, the same link over http often works on older TVs.
    station.links.forEach(function (link) { addLink(links, link.replace(/^https:/, 'http:')); });
    try { localStorage.setItem('my-tv-station', station.name); } catch (e) { /* storage is off */ }
    say('Connecting to ' + station.name + '\u2026');
    tryNextLink();
    refresh();
  }

  function tryNextLink() {
    var result;
    clearTimeout(connectTimer);
    if (!links.length) {
      var name = current.name;
      stop();
      say(name + ' isn\u2019t available right now. Try another station.');
      return;
    }
    audio.src = links.shift();
    connectTimer = setTimeout(tryNextLink, CONNECT_SECONDS * 1000);
    result = audio.play();
    // Failures are handled by the "error" event, so the promise only needs silencing.
    if (result && result['catch']) { result['catch'](function () {}); }
  }

  function stop() {
    clearTimeout(connectTimer);
    current = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    say(prompt());
    refresh();
  }

  audio.addEventListener('playing', function () {
    if (!current) { return; }
    clearTimeout(connectTimer);
    hasPlayed = true;
    say('Playing ' + current.name);
  });

  audio.addEventListener('waiting', function () {
    if (current && hasPlayed) { say('Buffering ' + current.name + '\u2026'); }
  });

  function dropped() {
    if (!current) { return; }
    // A station that was playing gets a fresh start; one that never played moves to its next link.
    if (hasPlayed) { play(current); } else { tryNextLink(); }
  }
  audio.addEventListener('error', dropped);
  audio.addEventListener('ended', dropped);

  // ---- Used by app.js ----
  return {
    start: function (changed) {
      onChange = changed;
      setStations(STATIONS);
      say(prompt());
      download(0);
    },
    open: refresh,
    stop: stop,
    nowPlaying: function () { return current ? current.name : ''; },
    step: function (by) {
      if (!current || !stations.length) { return; }
      focused = (focused + by + stations.length) % stations.length;
      play(stations[focused]);
    },
    toggle: function () {
      if (current) { stop(); } else if (stations[focused]) { play(stations[focused]); }
    },
    key: function (key) {
      var to = focused;
      if (key === LEFT && focused % COLUMNS > 0) { to = focused - 1; }
      if (key === RIGHT && focused % COLUMNS < COLUMNS - 1) { to = focused + 1; }
      if (key === UP) { to = focused - COLUMNS; }
      if (key === DOWN) { to = Math.min(focused + COLUMNS, stations.length - 1); }
      if (to >= 0 && to < stations.length) { focused = to; hasMoved = true; }
      if (key === OK && stations[focused]) {
        if (isOn(stations[focused])) { stop(); } else { play(stations[focused]); }
      }
      refresh();
    }
  };
}());
