// Written in older JavaScript (ES5) on purpose: 2017-2018 TVs have a browser
// from about 2016, and one piece of newer syntax would stop the whole file.
(function () {
  'use strict';

  var LEFT = 37, RIGHT = 39, DOWN = 40, OK = 13;
  // 10009 is Back on a Samsung remote. Escape does the same on a computer.
  var BACK = 10009, ESCAPE = 27;

  var PLAY_PAUSE = 10252, PLAY = 415, PAUSE = 19, STOP = 413;
  var CHANNEL_UP = 427, CHANNEL_DOWN = 428;

  var KEY_NAMES = {
    37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 13: 'OK',
    403: 'Red', 404: 'Green', 405: 'Yellow', 406: 'Blue', 10252: 'Play / Pause',
    415: 'Play', 19: 'Pause', 413: 'Stop', 427: 'Channel up', 428: 'Channel down'
  };
  var THEMES = ['midnight', 'forest', 'sunset', 'light'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var SCENES = [
    'linear-gradient(160deg, #0f2027, #2c5364)',
    'linear-gradient(160deg, #42275a, #b0607a)',
    'linear-gradient(160deg, #134e5e, #71b280)',
    'linear-gradient(160deg, #b24a2f, #f0a35e)'
  ];

  var tiles = document.querySelectorAll('.tile');
  var screen = 'home';
  var focused = 0;
  var theme = THEMES[0];
  var slideNumber = 0;
  var slideTimer = null;

  function el(id) { return document.getElementById(id); }
  function twoDigits(n) { return (n < 10 ? '0' : '') + n; }

  // ---- Clock ----
  function timeText(now) {
    var h = now.getHours();
    var m = twoDigits(now.getMinutes());
    if (CONFIG.use24HourClock) { return twoDigits(h) + ':' + m; }
    return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
  }

  function greeting(hour) {
    if (hour >= 5 && hour < 12) { return 'Good morning'; }
    if (hour >= 12 && hour < 18) { return 'Good afternoon'; }
    return 'Good evening';
  }

  function updateClock() {
    var now = new Date();
    el('clock').textContent = timeText(now);
    el('photo-clock').textContent = timeText(now);
    el('date').textContent = DAYS[now.getDay()] + ' ' + now.getDate() + ' ' + MONTHS[now.getMonth()];
    el('greeting').textContent = greeting(now.getHours()) + (CONFIG.name ? ', ' + CONFIG.name : '');
    Radio.tick(timeText(now), now.getHours());
  }

  // ---- Colours (remembered after the app closes) ----
  function setTheme(name) {
    theme = THEMES.indexOf(name) === -1 ? THEMES[0] : name;
    document.body.className = theme;
    el('theme-name').textContent = theme;
  }

  function nextTheme() {
    setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);
    try { localStorage.setItem('my-tv-theme', theme); } catch (e) { /* storage is off */ }
  }

  function savedTheme() {
    try { return localStorage.getItem('my-tv-theme'); } catch (e) { return null; }
  }

  // ---- Photo frame ----
  function slideCount() { return CONFIG.photos.length || SCENES.length; }

  function showSlide(number) {
    slideNumber = (number + slideCount()) % slideCount();
    var front = document.querySelector('.slide.visible');
    var back = front === el('slide-a') ? el('slide-b') : el('slide-a');
    back.style.backgroundImage = CONFIG.photos.length
      ? 'url("photos/' + encodeURIComponent(CONFIG.photos[slideNumber]) + '")'
      : SCENES[slideNumber];
    back.className = 'slide visible';
    if (front) { front.className = 'slide'; }

    clearTimeout(slideTimer);
    slideTimer = setTimeout(function () { showSlide(slideNumber + 1); }, CONFIG.photoSeconds * 1000);
  }

  // ---- Moving between screens ----
  function show(name) {
    el(screen).className = 'screen';
    screen = name;
    el(screen).className = 'screen active';
    clearTimeout(slideTimer);
    if (name === 'photos') { showSlide(slideNumber); }
    if (name === 'radio') { Radio.open(); }
  }

  function focusTile(index) {
    if (index < 0 || index >= tiles.length) { return; }
    tiles[focused].className = 'tile';
    focused = index;
    tiles[focused].className = 'tile focused';
  }

  function openTile() {
    var target = tiles[focused].getAttribute('data-open');
    if (target === 'colours') { nextTheme(); } else { show(target); }
  }

  // Back on the home screen returns to TizenBrew, or closes the app if there is nothing behind it.
  function leaveApp() {
    Radio.stop();
    if (history.length > 1) { history.back(); return; }
    if (window.tizen && tizen.application) { tizen.application.getCurrentApplication().exit(); }
  }

  // ---- Radio: works from every screen, so it can play behind the clock or photos ----
  function showNowPlaying() {
    var name = Radio.nowPlaying();
    el('radio-tile').textContent = name ? 'On: ' + name : 'Kenyan stations';
  }

  function radioButton(key) {
    if (key === PLAY_PAUSE) { Radio.toggle(); }
    if (key === PLAY && !Radio.nowPlaying()) { Radio.toggle(); }
    if ((key === PAUSE || key === STOP) && Radio.nowPlaying()) { Radio.stop(); }
    if (key === CHANNEL_UP) { Radio.step(1); }
    if (key === CHANNEL_DOWN) { Radio.step(-1); }
  }

  // The TV keeps the channel buttons to itself unless an app asks for them.
  ['ChannelUp', 'ChannelDown'].forEach(function (name) {
    try { tizen.tvinputdevice.registerKey(name); } catch (e) { /* not on a TV */ }
  });

  // ---- Remote control ----
  document.addEventListener('keydown', function (event) {
    var key = event.keyCode;

    if (key === BACK || key === ESCAPE) {
      event.preventDefault();
      if (screen === 'home') { leaveApp(); } else { show('home'); }
      return;
    }

    if (screen !== 'remote') { radioButton(key); }

    if (screen === 'home') {
      if (key === LEFT) { focusTile(focused - 1); }
      if (key === RIGHT) { focusTile(focused + 1); }
      if (key === OK) { openTile(); }
    } else if (screen === 'photos') {
      if (key === LEFT) { showSlide(slideNumber - 1); }
      if (key === RIGHT) { showSlide(slideNumber + 1); }
    } else if (screen === 'radio') {
      Radio.key(key);
    } else if (screen === 'remote') {
      el('key-name').textContent = KEY_NAMES[key] || 'Unnamed button';
      el('key-code').textContent = 'Code ' + key;
    }

    if (key >= LEFT && key <= DOWN) { event.preventDefault(); }
  });

  setTheme(savedTheme() || CONFIG.theme);
  focusTile(0);
  Radio.start(showNowPlaying);
  updateClock();
  setInterval(updateClock, 1000);
  show('home');
}());
