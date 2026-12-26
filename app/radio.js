// The radio player. Stations come from Radio Browser (radio-browser.info), a free
// community directory that tests every link daily. If it can't be reached, the
// saved list in stations.js is used instead.
var Radio = (function () {
  'use strict';

  var LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, OK = 13;
  var VISIBLE_ROWS = 6;
  var CONNECT_SECONDS = 12;
  // Left and Right wait this long, so skipping past stations doesn't connect to each one.
  var SKIP_DELAY = 400;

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
  var status = 'idle';      // 'idle', 'connecting', 'on', 'buffering' or 'failed'
  var failed = null;        // the station that just couldn't be reached
  var directoryFailed = false;
  var look = '';            // 'day' or 'night'
  var pictures = [];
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

  // Uses the one in stations.js, or one that is part of the name, like "Easy FM 101.5".
  function frequencyOf(station) {
    var found = /(\d{2,3}\.\d)(?!\d)/.exec(station.name);
    if (station.frequency) { return station.frequency; }
    return found && found[1] >= 87.5 && found[1] <= 108 ? found[1] : '';
  }

  // The directory gives languages like "english,swahili".
  function aboutFor(entry) {
    var languages = [];
    (entry.language || '').split(',').forEach(function (language) {
      var word = language.replace(/american|british/i, '').trim();
      word = word.charAt(0).toUpperCase() + word.slice(1);
      if (word && languages.indexOf(word) === -1) { languages.push(word); }
    });
    return languages.length ? 'In ' + languages.slice(0, 2).join(' and ') : 'Kenyan radio';
  }

  function fromDirectory(entries) {
    var byName = {}, list = [];
    entries.forEach(function (entry) {
      var name = (entry.name || '').replace(/\s+/g, ' ').trim();
      var key = sameName(name);
      var entryLinks = linksFor(entry);
      if (!name || !entryLinks.length || HIDDEN_STATIONS.indexOf(name) !== -1) { return; }
      if (!byName.hasOwnProperty(key)) {
        byName[key] = { name: name, about: aboutFor(entry), links: [] };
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
      var station = { name: saved.name, frequency: saved.frequency, about: saved.about, links: [] };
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
      drawScene();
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

  // ---- The list on the glass ----
  function part(tag, name, text) {
    var node = document.createElement(tag);
    node.className = name;
    node.textContent = text;
    return node;
  }

  function drawStations() {
    var list = el('stations');
    list.innerHTML = '';
    stations.forEach(function (station) {
      var row = part('div', 'station', '');
      var side = part('div', 'side', '');
      row.appendChild(part('div', 'name', station.name));
      side.appendChild(part('span', 'frequency', frequencyOf(station)));
      side.appendChild(part('span', 'on-air', 'On air'));
      row.appendChild(side);
      list.appendChild(row);
    });
    refresh();
  }

  function refresh() {
    var rows = el('stations').children;
    var height = rows.length ? rows[0].offsetHeight : 0;
    var i, name;
    for (i = 0; i < rows.length; i += 1) {
      name = 'station' + (i === focused ? ' focused' : '') + (hasPlayed && isOn(stations[i]) ? ' playing' : '');
      if (rows[i].className !== name) { rows[i].className = name; }
    }
    topRow = Math.min(topRow, focused);
    topRow = Math.max(topRow, focused - VISIBLE_ROWS + 1);
    el('stations').style.transform = 'translateY(-' + (topRow * height) + 'px)';
    el('bar').style.transform = 'translateY(' + ((focused - topRow) * height) + 'px)';
    el('bar').style.display = rows.length ? 'block' : 'none';
    drawScene();
  }

  // ---- The radio, its buttons and the top of the glass ----
  var STATUS_TEXT = {
    idle: 'Press OK to play', connecting: 'Connecting\u2026', on: 'On air now',
    buffering: 'Buffering\u2026', failed: 'Not available right now'
  };
  var LIGHTS = { on: ' on', connecting: ' waiting', buffering: ' waiting' };

  // "Jabulani Radio - Eldoret (Kenya)" becomes "Jabulani".
  function shortName(name) {
    return name.replace(/\(.*?\)| - .*$/g, ' ').replace(/[.\s]*\b(fm|radio|kenya)\b/gi, ' ')
      .replace(/\s+/g, ' ').trim() || name;
  }

  // Breaks a name in two at the space nearest its middle.
  function onTwoLines(name) {
    var middle = name.length / 2, best = -1, i;
    for (i = 0; i < name.length; i += 1) {
      if (name.charAt(i) === ' ' && Math.abs(i - middle) < Math.abs(best - middle)) { best = i; }
    }
    return best > 0 ? name.slice(0, best) + '\n' + name.slice(best + 1) : name;
  }

  // Shows the text at "size", or smaller if it would be too wide. Returns the size used.
  function fit(box, text, size) {
    var words = box.firstElementChild;
    words.textContent = text;
    box.style.fontSize = size + 'rem';
    if (words.offsetWidth > box.clientWidth) {
      size = Math.floor(size * 100 * box.clientWidth / words.offsetWidth) / 100;
      box.style.fontSize = size + 'rem';
    }
    return size;
  }

  function drawName(name) {
    var box = el('radio-name');
    box.className = '';
    // Very long names go on two lines, which the style sheet sizes.
    if (fit(box, name, 6.4) < 3) { box.className = 'long'; box.style.fontSize = ''; }
  }

  function drawDisplay(station) {
    var text = frequencyOf(station) || shortName(station.name);
    if (fit(el('display'), text, 4) < 2.2) { fit(el('display'), onTwoLines(text), 2.4); }
  }

  function turnKnob(station) {
    var frequency = frequencyOf(station);
    var place = frequency ? (frequency - 87.5) / 20.5 : focused / stations.length;
    el('knob').style.transform = 'rotate(' + Math.round(place * 270 - 135) + 'deg)';
  }

  // While a station is on the radio shows that one. Otherwise it follows the list.
  function drawScene() {
    var station = current || failed || stations[focused];
    el('scene').className = look + (LIGHTS[status] || '');
    if (!station) {
      el('radio-status').textContent = '';
      el('radio-about').textContent = directoryFailed ? 'Check the TV\u2019s internet connection' : 'Loading stations\u2026';
      drawName(directoryFailed ? 'No stations' : 'Radio');
      return;
    }
    el('radio-status').textContent = STATUS_TEXT[status];
    el('radio-about').textContent = status === 'failed' ? 'Try another station' : station.about || 'Kenyan radio';
    drawName(station.name);
    drawDisplay(station);
    turnKnob(station);
  }

  function setLook(next) {
    if (next === look) { return; }
    look = next;
    // Loaded early, and kept, so the radio screen opens with its picture already there.
    pictures = ['', '-lit', '-pressed'].map(function (piece) {
      var picture = new Image();
      picture.src = 'radio/' + look + piece + '.jpg';
      return picture;
    });
    drawScene();
  }

  function press(button) {
    el(button).className = 'button down';
    setTimeout(function () { el(button).className = 'button'; }, 180);
  }

  function setStatus(next) {
    status = next;
    refresh();
    onChange();
  }

  // ---- Playing ----
  function play(station, delay) {
    clearTimeout(connectTimer);
    audio.pause();
    current = station;
    failed = null;
    hasPlayed = false;
    links = station.links.slice();
    // If an https link fails, the same link over http often works on older TVs.
    station.links.forEach(function (link) { addLink(links, link.replace(/^https:/, 'http:')); });
    try { localStorage.setItem('my-tv-station', station.name); } catch (e) { /* storage is off */ }
    setStatus('connecting');
    if (delay) { connectTimer = setTimeout(tryNextLink, delay); } else { tryNextLink(); }
  }

  function tryNextLink() {
    var result;
    clearTimeout(connectTimer);
    if (!links.length) {
      failed = current;
      stop();
      setStatus('failed');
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
    hasPlayed = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setStatus('idle');
  }

  function indexOfCurrent() {
    var index = focused;
    stations.forEach(function (station, i) { if (isOn(station)) { index = i; } });
    return index;
  }

  // Plays the station before or after the one that is on.
  function skip(by) {
    if (!stations.length) { return; }
    press(by < 0 ? 'button-back' : 'button-next');
    focused = (indexOfCurrent() + by + stations.length) % stations.length;
    hasMoved = true;
    play(stations[focused], SKIP_DELAY);
  }

  function playOrStop() {
    press('button-main');
    if (isOn(stations[focused])) { stop(); } else if (stations[focused]) { play(stations[focused]); }
  }

  audio.addEventListener('playing', function () {
    if (!current) { return; }
    clearTimeout(connectTimer);
    hasPlayed = true;
    setStatus('on');
  });

  audio.addEventListener('waiting', function () {
    if (current && hasPlayed) { setStatus('buffering'); }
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
      download(0);
      // Text is measured to fit, so measure again once the lettering has loaded.
      if (document.fonts && document.fonts.ready) { document.fonts.ready.then(drawScene); }
    },
    open: refresh,
    stop: stop,
    nowPlaying: function () { return current ? current.name : ''; },
    step: function (by) { if (current) { skip(by); } },
    toggle: function () {
      if (current) { press('button-main'); stop(); } else { playOrStop(); }
    },
    tick: function (time, hour) {
      var wanted = CONFIG.radioLook;
      if (wanted !== 'day' && wanted !== 'night') { wanted = hour >= 6 && hour < 18 ? 'day' : 'night'; }
      el('radio-clock').textContent = time;
      setLook(wanted);
    },
    key: function (key) {
      if (key === LEFT) { skip(-1); }
      if (key === RIGHT) { skip(1); }
      if (key === OK) { playOrStop(); }
      if ((key === UP && focused > 0) || (key === DOWN && focused < stations.length - 1)) {
        focused += key === UP ? -1 : 1;
        hasMoved = true;
        if (failed) { failed = null; status = 'idle'; }
        refresh();
      }
    }
  };
}());
