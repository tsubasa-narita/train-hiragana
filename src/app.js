import { trainFacts, trainFactText, pickTrainFact } from './train-facts.js';
import { quizImageFile } from './quiz-images.js';
import { newTrace, traceMarkup, mountTrace, switchTraceScript } from './trace.js';
import { kanaInScript } from './kana-script.js';
import { connectMarkup, mountConnect } from './connect.js';
import { newConnect, readGarage, nextConnectTrain } from './connect-engine.js';
import { CONNECT_MODELS } from './connect-assets.js';
import { fillMarkup, mountFill } from './fill.js';
import { wordMarkup, mountWord, wordHomeCard } from './word.js';
import { newWordJourney, advanceWord, readWordPreferences, restoreWordJourney } from './word-engine.js';
import { newFillJourney, advanceFill, readFillPreferences } from './fill-engine.js';
import { installMarkup, installApp } from './pwa.js';
import { TRAINS, QUIZ_CARDS, BASIC_KANA, KANA_ROWS, ROWS, kanaRow, normalizeRows, orderedLetters, nextJourneyOffset, targetIndices, makeChoices, makeJourney, quizTarget, readProgress } from './data.js';
import { REWARD_TRAINS, showTrainReward, stopTrainReward, unlockRewardAudio, rewardBookId, preloadTrainReward } from './reward.js';
import { REWARD_SCENARIOS } from './reward3d-scenarios.js';
import { kanaCue, playVoice, playVoiceSequence, stopVoice } from './voice.js';
import { questionText, hintText, praiseText, tracePromptText, VOICE_SAMPLE, FIND_COMPOUND_PROMPT } from './voice-lines.js';

const root = document.querySelector('#app');
let storage;
try { storage = window.localStorage; } catch { storage = null; }
const progress = readProgress(storage);
const kana = text => kanaInScript(text, progress.script);
const scriptLabel = () => progress.script === 'katakana' ? 'カタカナ' : 'ひらがな';
let wordState = null, disposeWord, wordSavingFailed = false;
const wordPreferences = readWordPreferences(storage);
function saveWord() {
  try { storage.setItem('train-word-v1', JSON.stringify(wordPreferences)); }
  catch { wordSavingFailed = true; }
}
function chooseWord() {
  preloadTrainReward();
  stopVoice(); cancelAdvance();
  wordState = newWordJourney({ length: wordPreferences.length, choices: wordPreferences.choices, stamps: progress.stamps });
  unlockRewardAudio(progress.sound); render(); window.scrollTo(0, 0);
}
function creditWord(state) {
  if (state.credited) return;
  state.credited = true;
  const card = state.cards[state.station];
  if (!progress.stamps.includes(card.id)) progress.stamps.push(card.id);
  if (state.station === 4) progress.trips++;
  save();
}
function nextWord() {
  if (wordState?.phase !== 'ready') return;
  stopVoice();
  if (wordState.station === 4) {
    wordState.finished = true; mode = 'word'; journey = [...wordState.cards];
    navigate('finish', { replace: true }); reward();
  } else if (advanceWord(wordState)) { render(); window.scrollTo(0, 0); }
}
let fillState = null, disposeFill, fillSavingFailed = false;
const fillPreferences = readFillPreferences(storage);
function saveFill() {
  try { storage.setItem('train-fill-v1', JSON.stringify(fillPreferences)); }
  catch { fillSavingFailed = true; }
}
function chooseFill(preferredId) {
  preloadTrainReward();
  stopVoice(); cancelAdvance();
  fillState = newFillJourney({ rows: progress.rows, ...fillPreferences, preferredId, stamps: progress.stamps });
  unlockRewardAudio(progress.sound); render(); window.scrollTo(0, 0);
}
function creditFill(state) {
  if (state.credited) return;
  state.credited = true;
  const card = state.cards[state.station];
  fillPreferences.recent[card.id] = card.hole;
  if (!progress.stamps.includes(card.id)) progress.stamps.push(card.id);
  if (state.station === 4 && !fillPreferences.completed.includes(state.id)) {
    progress.trips++;
    fillPreferences.completed = [...fillPreferences.completed, state.id].slice(-30);
  }
  save(); saveFill();
}
function nextFill() {
  if (fillState?.phase !== 'ready') return;
  stopVoice();
  if (fillState.station === 4) {
    fillState.finished = true; mode = 'fill'; journey = [...fillState.cards];
    navigate('finish', { replace: true }); reward();
  } else if (advanceFill(fillState)) { render(); window.scrollTo(0, 0); }
}
let connectState = null, disposeConnect;
let connectGarage = readGarage(storage, TRAINS), connectSavingFailed = false;
function chooseConnect(id) {
  preloadTrainReward();
  const train = TRAINS.find(t => t.id === id);
  if (!train) return;
  const completedCards = connectState?.completedCards || [];
  stopVoice(); connectState = { ...newConnect(train, connectGarage.length === 0), completedCards };
  render(); if (progress.sound) playVoiceSequence([train.name, [...train.name][connectState.index]]);
}
function saveConnectTrain(train, state) {
  if (state.credited) return;
  state.credited = true;
  state.completedCards ||= [];
  state.completedCards.push(train);
  if (state.completedCards.length === 3) progress.trips++;
  connectGarage = connectGarage.filter(id => id !== train.id);
  connectGarage.push(train.id);
  if (!progress.stamps.includes(train.id)) progress.stamps.push(train.id);
  save();
  try { storage.setItem('train-connect-garage-v1', JSON.stringify(connectGarage)); }
  catch { connectSavingFailed = true; }
}
function nextConnect() {
  if (connectState?.phase !== 'ready') return;
  const completedCards = connectState.completedCards || [];
  if (completedCards.length >= 3) {
    connectState.finished = true;
    mode = 'connect'; journey = [...completedCards];
    navigate('finish', { replace: true }); reward();
    return;
  }
  chooseConnect(nextConnectTrain(TRAINS, completedCards, connectGarage, progress.stamps).id);
}
function browseConnect(phase) {
  stopVoice();
  const resume = connectState?.trainId ? connectState : connectState?.resume;
  connectState = { phase, completedCards: connectState?.completedCards || [], ...(resume ? { resume } : {}) };
  render(); window.scrollTo(0, 0);
}
let screen = 'home', mode = 'find', journey = [], station = 0, letterIndex = 0, answered = false;
let selectedTrain = 'hayabusa', choices = [], hint = '', wrong = '', savingFailed = false;
let currentFact = '';
const currentFactText = () => currentFact || trainFactText(journey[station]);
let audioContext;
let lastReward;
let advanceTimer;
let advanceVersion = 0;
let trail = [], rewardOpen = false, gameRows = [], gameOffset = 0;
let historyMoving = false;
let traceState = null, disposeTrace;
let selectedGalleryKana = 'あ', selectedAlphabetKana = null;
function speakTracePrompt() {
  if (!progress.sound) return;
  const { card, letter } = traceState;
  return playVoiceSequence(kanaCue(tracePromptText(card, letter), progress.script, [card.name, letter]));
}
function chooseTrace(rows, letter) {
  if (traceState?.rewardPending) return;
  const completedCards = traceState?.completedCards || [];
  traceState = { ...newTrace(rows, letter, progress.recentImages, progress.imageDecks, progress.stamps, progress.script), completedCards };
  save();
  render(); window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  speakTracePrompt();
}
function startTrace() {
  preloadTrainReward();
  traceState = newTrace(progress.rows, undefined, progress.recentImages, progress.imageDecks, progress.stamps, progress.script);
  save();
  unlockRewardAudio(progress.sound); navigate('trace'); speakTracePrompt();
}
function traceCompleted() {
  if (!progress.stamps.includes(traceState.card.id)) progress.stamps.push(traceState.card.id);
  progress.recentImages[traceState.letter] = traceState.card.image;
  traceState.completedCards ||= [];
  if (!traceState.credited) {
    traceState.credited = true;
    traceState.completedCards.push({ ...traceState.card, reviewLetter: traceState.letter });
    if (traceState.completedCards.length === 5) { progress.trips++; traceState.rewardPending = true; }
  }
  save(); render(); chime();
  const narration = speak('できたね！');
  if (traceState.rewardPending) scheduleTraceFinish(narration);
  const destination = root.querySelector('.trace-destination');
  if (destination && matchMedia('(max-width:650px)').matches) destination.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth', block: 'start' });
}
function scheduleTraceFinish(narration = Promise.resolve(true)) {
  advanceAfterNarration(narration, () => {
    if (screen !== 'trace' || !traceState?.rewardPending) return;
    traceState.rewardPending = false;
    mode = 'trace'; journey = [...traceState.completedCards];
    navigate('finish', { replace: true }); reward();
  });
}
const HISTORY_APP = 'train-hiragana-v1';
function cancelAdvance() { advanceVersion++; clearTimeout(advanceTimer); advanceTimer = undefined; }
function advanceAfterNarration(narration, callback) {
  cancelAdvance();
  const version = advanceVersion, earliest = Date.now() + 1000;
  Promise.resolve(narration).finally(() => {
    if (version !== advanceVersion) return;
    advanceTimer = setTimeout(() => { if (version === advanceVersion) callback(); }, Math.max(0, earliest - Date.now()));
  });
}
function rowSelection() {
  const letters = orderedLetters(progress.rows);
  const offset = progress.rows.length === 1 ? 0 : progress.journeyOffset;
  const preview = Array.from({ length: 5 }, (_, i) => kana(letters[(offset + i) % letters.length])).join(' → ');
  return `<section class="row-selection" aria-labelledby="row-heading"><div class="section-heading"><h2 id="row-heading">どの ぎょうで あそぶ？</h2><span>いくつでも えらべるよ</span></div><div class="row-buttons"><button data-action="all-rows" aria-pressed="${!progress.rows.length}">ぜんぶ</button>${ROWS.map(row => `<button data-action="row" data-row="${row.id}" aria-pressed="${progress.rows.includes(row.id)}"><b>${kana(row.id)}</b><span>ぎょう</span></button>`).join('')}</div><p>つぎの たび：${preview}。じゅんばんに あそぼう！</p></section>`;
}
const icon = (name) => ({ sound: '♪', back: '←', arrow: '→', star: '☆', book: '▤', home: '⌂' }[name]);
const imagePath = t => `./assets/trains/${quizImageFile(t.image)}`;
function save() {
  try { storage.setItem('train-hiragana-v1', JSON.stringify(progress)); }
  catch { savingFailed = true; }
}
function speak(text) {
  return progress.sound ? playVoice(text) : Promise.resolve(true);
}
function chime() {
  if (!progress.sound) return;
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume();
    [523.25, 659.25, 783.99].forEach((frequency, i) => {
      const osc = audioContext.createOscillator(), gain = audioContext.createGain();
      const start = audioContext.currentTime + i * .11;
      osc.frequency.value = frequency; osc.type = 'sine';
      gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(.07, start + .015);
      gain.gain.exponentialRampToValueAtTime(.001, start + .35);
      osc.connect(gain); gain.connect(audioContext.destination); osc.start(start); osc.stop(start + .36);
    });
  } catch { /* The visual celebration also works without audio. */ }
}
function trainSvg(extra = '') {
  return `<svg class="train-art ${extra}" viewBox="0 0 660 240" aria-hidden="true"><defs><linearGradient id="body" x2="0" y2="1"><stop stop-color="#fcfcf5"/><stop offset="1" stop-color="#e3eadd"/></linearGradient></defs><ellipse cx="344" cy="214" rx="285" ry="12" fill="#184e3e" opacity=".1"/><path d="M44 193H615M28 215H642" stroke="#9caf99" stroke-width="4"/><path d="M70 193l-13 22m75-22l-10 22m74-22l-7 22m74-22l-4 22m74-22v22m74-22l4 22m74-22l7 22m74-22l10 22m74-22l13 22" stroke="#a4b5a0" stroke-width="6"/><g class="train-body"><path d="M54 90q0-17 20-17h314q48 0 97 29l124 76q15 14-10 14H72q-18 0-18-18Z" fill="url(#body)" stroke="#d3ddd0" stroke-width="2"/><path d="M54 91q0-18 20-18h314q48 0 97 29l68 42H54Z" fill="#238d79"/><path d="M55 146h501l20 12H55Z" fill="#dd7b96"/><path d="M55 159h523l16 10H55Z" fill="#d2dfd2"/><path d="M421 94q35 7 58 23l34 21h-67l-38-40Z" fill="#264d4b"/><path d="M431 99l40 13" stroke="#91c9b7" stroke-width="4" stroke-linecap="round"/><rect x="78" y="92" width="37" height="35" rx="8" fill="#bce3d7"/><rect x="134" y="92" width="37" height="35" rx="8" fill="#bce3d7"/><rect x="190" y="92" width="37" height="35" rx="8" fill="#bce3d7"/><rect x="246" y="92" width="37" height="35" rx="8" fill="#bce3d7"/><rect x="306" y="87" width="49" height="96" rx="7" fill="none" stroke="#6ca28b" stroke-width="2"/><rect x="316" y="96" width="28" height="31" rx="5" fill="#bce3d7"/><path d="M371 76v114M62 76v110" stroke="#6ca28b" opacity=".6" stroke-width="2"/><ellipse cx="555" cy="174" rx="15" ry="4" fill="#fff8c0"/><text x="87" y="120" fill="#237663" font-size="26" font-weight="bold">${kana('あ')}</text><text x="142" y="120" fill="#237663" font-size="26" font-weight="bold">${kana('い')}</text><text x="198" y="120" fill="#237663" font-size="26" font-weight="bold">${kana('う')}</text><text x="254" y="120" fill="#237663" font-size="26" font-weight="bold">${kana('え')}</text><text x="320" y="120" fill="#237663" font-size="26" font-weight="bold">${kana('お')}</text></g></svg>`;
}
function header() {
  const switchLocked = screen === 'trace' && traceState?.rewardPending;
  const scriptSwitch = [
    { id: 'hiragana', glyph: 'あ', label: 'ひらがな' },
    { id: 'katakana', glyph: 'ア', label: 'カタカナ' },
  ].map(({ id, glyph, label }) =>
    `<button type="button" data-action="kana-script" data-script="${id}" aria-pressed="${progress.script === id}" ${switchLocked ? 'disabled' : ''}><b aria-hidden="true">${glyph}</b><span>${label}</span></button>`
  ).join('');
  return `<header class="header"><button class="brand" data-action="home" aria-label="ひらがなでんしゃ ホーム"><img src="./assets/icon.svg" alt=""/><span>ひらがな <b>でんしゃ</b></span></button><div class="header-actions"><button class="quiet sound" data-action="sound" aria-label="${progress.sound ? '音を消す' : '音を出す'}" aria-pressed="${progress.sound}">${icon('sound')} <span>おと ${progress.sound ? 'あり' : 'なし'}</span></button><button class="quiet parent" data-action="settings">おうちのかたへ</button></div><div class="kana-switch" role="group" aria-label="あそぶ もじ">${scriptSwitch}</div></header>`;
}
function nav() {
  return `<nav class="bottom-nav" aria-label="メニュー"><button data-action="home" class="${screen === 'home' ? 'active' : ''}"><span>⌂</span>ホーム</button><button data-action="collection" class="${screen === 'collection' ? 'active' : ''}"><span>▤</span>でんしゃ ずかん <small>${progress.stamps.length}/${TRAINS.length}</small></button><button data-action="alphabet" class="${screen === 'alphabet' ? 'active' : ''}"><span>${kana('あ')}</span>${kana('あいうえお')}</button></nav>`;
}
function home() {
  return `<main class="home"><section class="hero"><div class="hero-copy"><div class="eyebrow"><span></span> きょうも、もじの たびへ。</div><h1>もじを のせて、<br><em>しゅっぱつ！</em></h1><p>だいすきな でんしゃと、<br>${scriptLabel()}に あいに いこう。</p><div class="journey-note"><span>🎫</span> ひとたび 5えき。じぶんの ペースで。</div></div><div class="landscape"><div class="sun"></div><div class="cloud cloud-one"></div><div class="cloud cloud-two"></div><span class="floating-kana kana-ha">${kana('は')}</span><span class="floating-kana kana-ko">${kana('こ')}</span><span class="floating-kana kana-a">${kana('あ')}</span><div class="hill hill-back"></div><div class="hill hill-front"></div><div class="station-sign">${scriptLabel()}えき <span>${progress.script === 'katakana' ? 'KATAKANA' : 'HIRAGANA'} STATION</span></div>${trainSvg()}<span class="flower flower-one">✳</span><span class="flower flower-two">✳</span></div></section>${rowSelection()}<section class="play-section"><div class="section-heading"><h2>どんな たびに する？</h2><span>すきな あそびを えらんでね</span></div><div class="mode-grid"><button class="mode-card find-card" data-action="start-find"><div class="mode-label">まずは ここから <span>01</span></div><div class="mode-visual"><span class="mini-letter">${kana('は')}</span><span class="dotted-arrow">··· →</span><span class="mini-letter selected">${kana('は')}</span><span class="mini-letter small">${kana('こ')}</span></div><h3>もじを みつけよう <span>↗</span></h3><p>「${kana('はやぶさ')}」の「${kana('は')}」は どれかな？</p><div class="card-footer"><span>おなじ もじを タッチ</span><b>あそぶ →</b></div></button>${wordHomeCard(kana)}<button class="mode-card connect-card" data-action="start-connect"><div class="mode-label">ひともじから <span>02</span></div><div class="mode-visual linked"><span class="mini-letter">${kana('こ')}</span><i></i><span class="mini-letter">${kana('ま')}</span><i></i><span class="mini-letter empty">？</span></div><h3>なまえを つなごう <span>↗</span></h3><p>もじの しゃりょうを つなげてみよう。</p><div class="card-footer"><span>ひともじ ずつで だいじょうぶ</span><b>あそぶ →</b></div></button><button class="mode-card fill-card" data-action="start-fill"><div class="mode-label">ひとつ のせたら できあがり <span>NEW</span></div><div class="mode-visual linked"><span class="mini-letter">${kana('こ')}</span><i></i><span class="mini-letter empty">？</span><i></i><span class="mini-letter">${kana('ち')}</span></div><h3>もじを のせよう <span>↗</span></h3><p>なまえの あいた ところに、もじを ひとつ。</p><div class="card-footer"><span>ながい なまえも 1もじで かんせい</span><b>あそぶ →</b></div></button><button class="mode-card trace-card" data-action="start-trace"><div class="mode-label">ゆびで かいてみよう <span>03</span></div><div class="mode-visual"><span>${kana('よ')}</span><span>··· 🚃</span></div><h3>なぞって はしろう <span>↗</span></h3><p>ゆびに あわせて、でんしゃが はしるよ。</p><div class="card-footer"><span>かけたら でんしゃが とうちゃく</span><b>あそぶ →</b></div></button></div></section><section class="ticket" aria-label="旅の記録"><div class="ticket-icon">♧</div><div><h3>きみの でんしゃずかん</h3><p>あそんだ でんしゃが、ずかんに ふえるよ。</p></div><div class="ticket-count"><b>${progress.stamps.length}</b> / ${TRAINS.length}<span>でんしゃ</span></div><button data-action="collection" aria-label="でんしゃずかんを見る">みる <span>→</span></button></section></main>`;
}
function prepare() {
  answered = false; wrong = ''; hint = ''; currentFact = '';
  const letter = quizTarget(journey[station], letterIndex);
  choices = makeChoices(letter, mode === 'find' ? progress.findChoices : progress.level === 'match' ? 2 : 3, gameRows);
  progress.recentImages[letter] = journey[station].image;
  save();
}
function start(type, preferredId) {
  preloadTrainReward();
  cancelAdvance(); stopTrainReward(); lastReward = null;
  unlockRewardAudio(progress.sound);
  if (preferredId) {
    progress.rows = [kanaRow(TRAINS.find(t => t.id === preferredId).name[0])];
    progress.journeyOffset = 0; save();
  }
  gameRows = [...progress.rows]; gameOffset = progress.journeyOffset;
  mode = type;
  const compoundCount = {off:0, normal:1, more:3}[progress.findCompounds];
  journey = makeJourney(preferredId, gameRows, mode, gameOffset, progress.recentImages, progress.imageDecks, progress.stamps, compoundCount);
  station = 0; letterIndex = journey[0].targets[0]; prepare(); navigate('game'); prompt();
}
function reward(reuseSaved = false, restoring = false) {
  lastReward = showTrainReward({ train: reuseSaved ? lastReward : undefined, sound: progress.sound, speak, kana, onSoundChange: enabled => { progress.sound = enabled; save(); }, onPlayed: () => recordHistory(), onBook: train => {
    if (screen !== 'finish') return;
    const id = rewardBookId(train, TRAINS);
    rewardOpen = false; recordHistory();
    // Add fresh entries even when the journey started from this same book.
    trail = [...trail, screen]; screen = 'collection';
    history.pushState(null, '', '#collection'); render(); window.scrollTo(0, 0);
    if (id) {
      selectedTrain = id; trail = [...trail, screen]; screen = 'train';
      history.pushState(null, '', '#train'); render(); window.scrollTo(0, 0);
      speak(TRAINS.find(t => t.id === id).name);
    }
  }, onDone: () => {
    if (screen !== 'finish') return;
    if (rewardOpen) moveHistory(-1);
    else document.querySelector('.finish [data-action="home"]')?.focus({ preventScroll: true });
  } });
  if (!restoring) {
    rewardOpen = false; recordHistory();
    rewardOpen = true; history.pushState(snapshot(), '', '#reward');
  } else recordHistory();
}

function prompt() {
  if (!progress.sound) return;
  const train = journey[station], letter = quizTarget(train, letterIndex);
  const cues = [train.name, letter, FIND_COMPOUND_PROMPT];
  return playVoiceSequence(train.compound ? cues : kanaCue(questionText(train, letter), progress.script, cues));
}
function game() {
  const train = journey[station], target = quizTarget(train, letterIndex);
  const showTarget = progress.level === 'match' || hint || (mode === 'find' && answered);
  const hideAnswer = mode === 'find' && !showTarget;
  const before = train.name.slice(0, letterIndex), after = train.name.slice(letterIndex + target.length);
  const displayName = kana(hideAnswer ? before + '？' + after : train.name);
  const name = hideAnswer ? displayName : kana(before) + '<strong class="name-target">' + kana(target) + '</strong>' + kana(after);
  const carriages = [...train.name].map((c, i) => {
    const supplied = !train.targets.includes(i);
    const filled = supplied || i < letterIndex || (i === letterIndex && answered);
    const active = i === letterIndex && !answered;
    return '<span class="carriage ' + (supplied ? 'supplied' : filled ? 'filled' : active ? 'waiting' : '') + '">' + (filled ? kana(c) : active && showTarget ? '<span class="ghost">' + kana(c) + '</span>' : '・') + '</span>';
  }).join('');
  return `<main class="game${train.compound ? ' compound-game' : ''}"><div class="game-top"><button class="quiet" data-action="home">← えきに もどる</button><span>${gameRows.length ? kana(gameRows.join('・')) + ' ぎょう' : 'ぜんぶの ぎょう'} / ${mode === 'find' ? 'もじを みつけよう' : 'なまえを つなごう'}</span><b>${station + 1} / 5 えき</b></div>
  <div class="route" aria-label="${station + 1}駅目、全5駅">${journey.map((_, i) => '<span class="' + (i < station ? 'passed' : i === station ? 'current' : '') + '">' + (i < station ? '✓' : i + 1) + '</span>').join('')}</div>
  <section class="game-board"><div class="train-picture"><img src="${imagePath(train)}" alt="${hideAnswer ? 'でんしゃのイラスト' : kana(train.name) + 'のイラスト'}"/>${train.historical ? '<span class="history-tag">むかしの てつどう</span>' : ''}<span class="picture-tag" style="--train-color:${train.color}">${displayName}</span></div>
  <div class="question${train.compound ? ' compound-question' : ''}"><span class="eyebrow">${mode === 'find' ? (train.compound ? 'ふたつで ひとつの おと' : letterIndex === 0 ? 'はじめの もじは？' : (letterIndex + 1) + 'ばんめの もじは？') : 'えらんだ もじを のせよう'}</span>
  <h1>${mode === 'find' ? name + ' の <strong>「' + (showTarget ? kana(target) : '？') + '」</strong>' : kana(train.name) + ' を つくろう'}</h1>
  ${mode === 'connect' ? '<div class="carriages">' + carriages + '</div>' : '<div class="target-letter">' + (showTarget ? kana(target) : '♪') + '</div>'}
  <button class="listen-button" data-action="listen" ${answered ? 'disabled' : ''}>♪ もういちど きく</button>
  <p class="instruction">${answered ? 'のせられたね！' : !showTarget ? 'きこえた もじを タッチしてね' : train.compound ? 'おなじ くみあわせを タッチしてね' : 'おなじ もじを タッチしてね'}</p>
  <div class="choices">${choices.map(c => '<button class="choice ' + (wrong === c ? 'try-again ' : '') + (answered && c === target ? 'correct' : '') + '" data-action="answer" data-letter="' + c + '" ' + (answered ? 'disabled' : '') + ' aria-label="' + kana(c) + '">' + kana(c) + '</button>').join('')}</div>
  <div class="feedback ${answered ? 'success' : ''}" role="status" aria-live="polite">${answered ? mode === 'find' ? '✓ ' + currentFactText().replaceAll(train.name, kana(train.name)) : '✦ できたね！' : hint ? hintText(kana(target)) : wrong ? 'もういちど きいてみよう。' : 'ゆっくりで だいじょうぶ。'}</div>
  ${answered ? '<p class="auto-next">つぎへ すすむよ…</p><button class="hint-button" data-action="next">いま すすむ →</button>' : '<button class="hint-button" data-action="hint">もじを みせて</button>'}</div></section></main>`;
}
function advance() {
  if (screen !== 'game' || !answered) return;
  cancelAdvance(); stopVoice();
  const train = journey[station];
  const nextIndex = train.targets.find(i => i > letterIndex);
  if (mode === 'connect' && nextIndex !== undefined) {
    letterIndex = nextIndex; prepare(); render(); prompt(); return;
  }
  if (station === journey.length - 1) {
    progress.trips++;
    if (progress.rows.join() === gameRows.join()) progress.journeyOffset = nextJourneyOffset(gameRows, gameOffset); save(); navigate('finish', { replace: true }); reward(); return;
  }
  station++; letterIndex = journey[station].targets[0]; prepare(); render(); prompt();
}
function answer(letter) {
  if (screen !== 'game' || answered) return;
  const train = journey[station], target = quizTarget(train, letterIndex);
  if (letter !== target) {
    wrong = letter;
    if (mode === 'find') {
      if (progress.level === 'match') hint = hintText(target);
      render();
      speak(letter);
    } else {
      hint = hintText(target);
      if (train.compound) prompt();
      else if (progress.sound) playVoiceSequence(kanaCue(hint, progress.script, [target]));
      render();
    }
    return;
  }
  answered = true; wrong = ''; hint = ''; chime();
  if (mode === 'find') currentFact = pickTrainFact(train, progress.recentFacts).text;
  if (mode === 'find' || letterIndex === train.targets.at(-1)) {
    if (!progress.stamps.includes(train.id)) progress.stamps.push(train.id);
    save();
  }
  render(); advanceAfterNarration(speak(mode === 'find' ? currentFactText() : 'できたね！'), advance);
}
function finish() {
  return `<main class="finish"><div class="finish-seal">★</div><div class="eyebrow">${mode === 'connect' ? '3つの なまえ、つながったね！' : '5えきの たび、とうちゃく！'}</div><h1>やったね、<br>すてきな うんてんしゅ！</h1><p>きょうは こんな でんしゃと あそんだよ。</p><div class="earned-trains">${journey.map(t => `<div><img src="${imagePath(t)}" alt=""/><b>${kana(t.name)}</b><span>✓</span></div>`).join('')}</div><div class="finish-actions">${mode === 'connect' ? '<button class="primary" data-action="start-connect">もういっかい つなごう →</button>' : mode === 'word' ? '<button class="primary" data-action="start-word">もういっかい よもう →</button>' : mode === 'fill' ? '<button class="primary" data-action="start-fill">もういっかい のせよう →</button>' : ''}<button class="primary" data-action="home">えきに もどる ⌂</button><button class="secondary" data-action="collection">ずかんを みる →</button></div><p class="gentle-note">つづきは また こんどでも。おつかれさま！</p></main>`;
}
function collection() {
  return `<main class="library"><div class="page-heading"><div class="eyebrow">きみだけの でんしゃずかん</div><h1>すきな でんしゃ、みつけた？</h1><p>でんしゃを タッチして、なまえを きいてみよう。</p><span class="collection-total">あそんだ でんしゃ <b>${progress.stamps.length} / ${TRAINS.length}</b></span><button class="kana-library-link" data-action="kana-library">${kana('あいうえお')} から<br/>でんしゃの えを みる →</button></div><div class="train-grid">${TRAINS.map(t => `<button class="train-card" data-action="train" data-id="${t.id}"><div class="train-thumbnail"><img src="${imagePath(t)}" alt="" loading="lazy"/>${progress.stamps.includes(t.id) ? '<span class="stamp">✓ あそんだよ</span>' : ''}</div><div class="train-card-caption"><b>${kana(t.name)}</b><span>♪</span></div><p>${t.detail}</p></button>`).join('')}</div></main>`;
}
function baseKana(character) { return character.normalize('NFD')[0]; }
function kanaLibrary() {
  const cards = QUIZ_CARDS.filter(card => targetIndices(card).some(index => baseKana(card.name[index]) === selectedGalleryKana));
  return `<main class="kana-library"><button class="quiet" data-action="collection">← ずかんに もどる</button><div class="page-heading"><div class="eyebrow">もじと でんしゃの え ずかん</div><h1>「${kana(selectedGalleryKana)}」の でんしゃ</h1><p>この もじの クイズに でてくる えを、ぜんぶ みられるよ。</p></div><div class="kana-library-letters" aria-label="もじを えらぶ">${BASIC_KANA.map(letter => `<button data-action="gallery-kana" data-letter="${letter}" aria-pressed="${letter === selectedGalleryKana}">${kana(letter)}</button>`).join('')}</div><p class="kana-library-count">${cards.length}まい の え</p><div class="train-grid kana-image-grid">${cards.map(card => { const index = targetIndices(card).find(i => baseKana(card.name[i]) === selectedGalleryKana); return `<button class="train-card" data-action="train" data-id="${card.id}"><div class="train-thumbnail"><img src="${imagePath(card)}" alt="${kana(card.name)}の イラスト" loading="lazy"/></div><div class="train-card-caption"><b>${kana(card.name)}</b><span class="kana-tag">「${kana(card.name[index])}」</span></div><p>この えで クイズに でるよ</p></button>`; }).join('')}</div></main>`;
}
function trainDetail() {
  const t = TRAINS.find(t => t.id === selectedTrain);
  return `<main class="train-detail"><button class="quiet" data-action="collection">← ずかんに もどる</button><img class="detail-image" src="${imagePath(t)}" alt="${kana(t.name)}のイラスト"/><h1>${kana(t.name)}</h1><p>${t.detail}</p><div class="name-letters">${[...t.name].map(c => `<button data-action="kana" data-letter="${c}">${kana(c)}</button>`).join('')}</div><div class="finish-actions">${mode === 'connect' ? '<button class="primary" data-action="start-connect">もういっかい つなごう →</button>' : ''}<button class="secondary" data-action="train-sound">♪ なまえを きく</button><button class="primary" data-action="train-play" >この でんしゃの ぎょうで あそぶ →</button></div></main>`;
}
function alphabetCaption(letter) {
  const train = TRAINS.find(t => t.name.includes(letter));
  return train ? `${kana(train.name)} の「${kana(letter)}」だね！` : `「${kana(letter)}」だね！`;
}
function alphabet() {
  return `<main class="alphabet"><div class="page-heading"><div class="eyebrow">もじの きっぷうりば</div><h1>${kana('あいうえお')}で あそぼう</h1><p>もじを タッチすると、こえが きこえるよ。</p></div><div class="kana-layout"><div class="kana-board">${KANA_ROWS.map((row, i) => `${i === 10 ? '<h2>てんてん・まるの もじ</h2>' : i === 15 ? '<h2>ちいさい もじ・のばす おと</h2>' : ''}<div class="kana-row">${[...row].map(c => c === ' ' ? '<span></span>' : `<button data-action="kana" data-letter="${c}" class="${c === selectedAlphabetKana ? 'playing' : ''}">${kana(c)}</button>`).join('')}</div>`).join('')}</div><aside class="kana-preview"><div class="preview-character" id="preview-character">${kana(selectedAlphabetKana || 'あ')}</div><p id="preview-caption" role="status">${selectedAlphabetKana ? alphabetCaption(selectedAlphabetKana) : 'すきな もじを おしてね'}</p>${trainSvg()}</aside></div></main>`;
}
function findCompoundSettings() {
  const options = [
    ['off', '出さない', '1文字ずつ練習します。'],
    ['normal', 'ふつう', '5問のうち1問を、2文字でひとつの音になる問題にします。'],
    ['more', '多め', '5問のうち最大3問に増やします。'],
  ];
  return `<fieldset><legend>「もじをみつけよう」の 小さい文字</legend>
    ${options.map(([value, label, detail]) => `<label><input type="radio" name="find-compounds" value="${value}" ${progress.findCompounds === value ? 'checked' : ''}><span><b>${label}</b><small>${detail}</small></span></label>`).join('')}
    <p>「じゅ」「きょ」「しゃ」などが出ます。選んだ行の中で、電車の名前に組み合わせがあるときに出題します。設定は次の旅から使います。</p></fieldset>`;
}
function settings() {
  return `<main class="settings"><button class="quiet" data-action="home">← ホームへ</button><h1>おうちのかたへ</h1><p>「好きな電車の名前」を入り口に、文字の形と音に親しむアプリです。最初は一緒に「はやぶさの、は！」と声をかけてみてください。</p><fieldset><legend>「もじをみつけよう」の 見本</legend><label><input type="radio" name="level" value="match" ${progress.level === 'match' ? 'checked' : ''}/> <span><b>おなじ文字をみつける（はじめはこちら）</b><small>見本の文字を見ながら選びます。選択肢の数は下で設定できます。</small></span></label><label><input type="radio" name="level" value="listen" ${progress.level === 'listen' ? 'checked' : ''}/> <span><b>見本なしで、音を聞いてみつける（むずかしい）</b><small>答えの文字を隠して、音を聞きながら選びます。まちがえても見本は出ず、「もじをみせて」でいつでも確認できます。</small></span></label></fieldset><fieldset><legend>「もじをみつけよう」の 選択肢</legend><label><input type="radio" name="find-choices" value="2" ${progress.findChoices === 2 ? 'checked' : ''}><span><b>2つから選ぶ（おすすめ）</b><small>はじめての文字も、ゆっくり見比べられます。</small></span></label><label><input type="radio" name="find-choices" value="3" ${progress.findChoices === 3 ? 'checked' : ''}><span><b>3つから選ぶ</b><small>見本がある遊び方でも3択にできます。</small></span></label><p>見本なしと3択を組み合わせると、音を聞いて3つから選ぶ遊びになります。見本の有無と選択肢の数は別々に設定できます。自動で難しくなることはありません。正解すると、その電車の短い紹介を声と文字で伝えます。同じ電車も紹介が変わり、直前と同じ話は続きません。読み終えてから次へ進みます。「いま すすむ」で紹介を飛ばせます。</p></fieldset>${findCompoundSettings()}<fieldset class="fill-help-settings"><legend>「もじをのせよう」の おてつだい</legend>${[['match','見本を見て2つから選ぶ（おすすめ）'],['guided','正しい文字1個だけで遊ぶ'],['listen','見本を隠し、音を聞いて2つから選ぶ']].map(([value,label]) => `<label><input type="radio" name="fill-level" value="${value}" ${fillPreferences.level === value ? 'checked' : ''}><span>${label}</span></label>`).join('')}<label><input type="checkbox" name="fill-extras" ${fillPreferences.extras ? 'checked' : ''}><span>濁音・半濁音・小さい文字・長音も穴にする</span></label><label><input type="checkbox" name="fill-auto" ${fillPreferences.auto ? 'checked' : ''}><span>完成の声を聞いた約1秒後に、自動で次へ進む</span></label></fieldset><p>「もじをのせよう」は、名前のどこか1か所を埋めたら1問完成です。長い名前でも答える回数は1回。選んだ行は穴にする文字へ適用し、位置は先頭以外もランダムです。5問の間は行と文字の難易度を固定します。間違えても減点せず、正しい文字だけにしてお手伝いします。自動で難しくなることはありません。5問完成でごほうびが走ります。</p><fieldset><legend>「ことばをよもう」の なまえの長さ</legend>${[[2,'2文字：とき・ひだ・ゆふ など'],[3,'3文字：こまち・さくら・なすの など'],[4,'4文字：はやぶさ・かがやき・いしづち など']].map(([length,label]) => `<label><input type="radio" name="word-length" value="${length}" ${wordPreferences.length === length ? 'checked' : ''}><span>${label}</span></label>`).join('')}<p>きっぷの数</p>${[3,4].map(count => `<label><input type="radio" name="word-choices" value="${count}" ${wordPreferences.choices === count ? 'checked' : ''}><span>${count}つから選ぶ</span></label>`).join('')}<label><input type="checkbox" name="word-auto" ${wordPreferences.auto ? 'checked' : ''}><span>名前を読み終えた約1秒後に、自動で次へ進む</span></label><p>最初に電車名を読み上げ、聞こえた名前を3択・4択の文字から選びます。問題中は絵を隠し、正解すると電車が現れます。「なまえを もういちど きく」で再生でき、「ひともじずつ きく」で音と文字を確認できます。きっぷの数も次に始める旅から適用します。長さは次に始める旅から適用され、自動では難しくなりません。行の選択は使いません。5問で読んだ名前を振り返り、ごほうび電車へ進みます。</p></fieldset><h2>出題する行について</h2><p>ホームで「あ・か・さ・た・な・は・ま・や・ら・わ」の行を複数選べます。1文字の問題は「${kana('あ→い→う→え→お')}」のように五十音順で出題します。1行だけなら毎回その行の最初から、複数の行や「ぜんぶ」なら完走するたびに続きの5文字へ進みます。や行・わ行だけのときは3文字を順に繰り返して5問にします。44文字は実在する列車・路線・鉄道会社の名前や愛称の先頭と一致します。「ぬ」は昔の沼尻軽便鉄道、「る」は昔の留萌本線です。先頭に使う名前を確認できない「を」「ん」だけ、言葉や名前の途中から出題します。図鑑から遊ぶと、その電車の先頭文字が属する行に切り替わり、行の最初から始まります。濁点・半濁点と小さい文字も元の行に含みます。「なまえをつなごう」では行の選択に関係なく、好きな電車から遊べます。専用車両のある${Object.keys(CONNECT_MODELS).length}車種は、初回も正しい文字を一つずつ表示して車両を連結します。その他の電車は最後の一文字から始め、次から名前全体を音声とお手本でつなぎます。</p><h2>いろいろな電車と景色</h2><p>清音46文字すべてに2枚以上のクイズ画像があります。自動で選ぶときは、選んだ文字などの条件に合う中から、図鑑にまだ記録されていない電車を優先します。図鑑は${TRAINS.length}種類。別の景色の絵でも、同じ電車のスタンプが付きます。</p><h2>指でなぞる練習</h2><p>「なぞって はしろう」では、ひらがな・カタカナそれぞれ基本46文字に対応しています。番号の電車から書き順どおりに指を動かすと、電車が線の上を走ります。指を離しても続きから遊べます。1文字書き終えると、その文字の電車の絵が登場し、図鑑にも記録します。「おてほん」で今の線の進み方を確認できます。文字の開始時に電車名と文字を読み上げます。5文字書けたらごほうび電車が走ります。途中は自分のペースで次の文字へ進めます。</p><h2>短い旅を、好きなペースで</h2><p>1回5駅。正解を少なくとも1秒見せ、電車の紹介やほめ言葉が終わってから次へ進みます。全問正解すると、7本の3DCG動画と、${REWARD_TRAINS.length}種類の電車が${REWARD_SCENARIOS.length}コースを走る3Dアニメーションが交互に登場します。どちらも約10秒です。見終えたら、その電車の図鑑を開けます。「なまえをつなごう」では3つの名前を完成させると、ごほうび電車が走ります。次の問題では、まだ図鑑に記録されていない専用車両の電車を優先し、同じ条件なら車庫の記録を考慮します。完成した編成を眺めてから、ボタンで次へ進めます。電車選びや車庫を開いても「つづきから」で戻れます。制限時間も、減点もありません。1駅ごとに図鑑に記録するので、途中で終わっても大丈夫です。図鑑の電車は最初からすべて見ることができます。</p><h2>やさしい案内の声</h2><p>アプリの案内は、明るく親しみやすい声で読み上げます。文字の音ははっきり、問題や電車の紹介、ほめ言葉は少しゆっくり案内します。</p><button class="secondary" data-action="voice-sample">♪ こえを きいてみる</button><p>音が出ない場合は「おと あり」と端末の音量を確認してください。録音を再生できないときは、端末に日本語の声があれば、その声で読み上げます。小さい文字は「ちいさい、つ」のように案内します。</p>${installMarkup()}<h2>戻る操作について</h2><p>Androidの戻る操作やブラウザの戻るボタンで、ひとつ前の画面に戻れます。クイズから設定を開いて戻ると、同じ問題の続きから遊べます。ごほうび表示中は、ごほうびを閉じます。</p><h2>保存とプライバシー</h2><p>図鑑・設定はこのブラウザ内に保存します。アカウント登録や広告、アクセス解析はありません。履歴を削除すると記録も消えます。${savingFailed ? '<strong>現在、このブラウザでは記録を保存できません。</strong>' : ''}</p><p>完走した旅：${progress.trips}回 ／ あそんだ電車：${progress.stamps.length}種類</p><details><summary>記録をリセットする</summary><p>図鑑の「あそんだよ」と完走回数を消します。設定は残ります。</p><button class="reset-button" data-action="reset">記録を消す</button></details></main>`;
}
function render() {
  disposeTrace?.(); disposeTrace = undefined;
  disposeConnect?.(); disposeConnect = undefined;
  disposeFill?.(); disposeFill = undefined;
  disposeWord?.(); disposeWord = undefined;
  recordHistory();
  const views = { home, game, finish, collection, 'kana-library': kanaLibrary, train: trainDetail, alphabet, settings, trace: () => traceMarkup(traceState), connect: () => connectMarkup(connectState, connectGarage, connectSavingFailed, kana), fill: () => fillMarkup(fillState, fillPreferences, progress.rows, fillSavingFailed, progress.sound, kana), word: () => wordMarkup(wordState, wordPreferences, progress.sound, wordSavingFailed, kana) };
  root.innerHTML = header() + views[screen]() + (!['game', 'trace', 'connect', 'fill', 'word'].includes(screen) ? nav() : '') + `<footer>ひらがな でんしゃ <span>きょうも、すきから はじめよう。</span></footer>`;
  if (screen === 'word') disposeWord = mountWord(root, wordState, {
    change: render, start: chooseWord, next: nextWord, credit: creditWord, chime, speak, stop: stopVoice,
    sound: progress.sound, auto: wordPreferences.auto,
    isCurrent: state => !historyMoving && screen === 'word' && wordState === state,
    length: length => { wordPreferences.length = length; saveWord(); render(); },
    choices: count => { wordPreferences.choices = count === 4 ? 4 : 3; saveWord(); render(); },
    pick: () => { stopVoice(); wordState = null; render(); window.scrollTo(0, 0); },
    pause: () => { wordPreferences.auto = !wordPreferences.auto; saveWord(); recordHistory(); return wordPreferences.auto; },
    enableSound: () => {
      progress.sound = true; save(); unlockRewardAudio(true);
      wordState.phase = 'intro'; render();
    },
  });
  if (screen === 'fill') disposeFill = mountFill(root, fillState, {
    change: render, start: chooseFill, next: nextFill, credit: creditFill,
    sound: progress.sound, auto: fillPreferences.auto, script: progress.script, sequence: playVoiceSequence, stop: stopVoice, chime,
    isCurrent: state => !historyMoving && screen === 'fill' && fillState === state,
    pause: () => { fillPreferences.auto = !fillPreferences.auto; saveFill(); render(); },
  });
  if (screen === 'trace') disposeTrace = mountTrace(root, traceState, { change: recordHistory, complete: traceCompleted, speak, prompt: speakTracePrompt, choose: chooseTrace, reset: () => { if (traceState.rewardPending) return; traceState = { ...traceState, stroke: 0, index: 0, complete: false }; render(); } });
  if (screen === 'connect') disposeConnect = mountConnect(root, connectState, {
    change: render, record: recordHistory, speak, sound: progress.sound, choose: chooseConnect,
    isCurrent: state => screen === 'connect' && connectState === state,
    credit: saveConnectTrain,
    next: nextConnect,
    pick: () => browseConnect('pick'),
    garage: () => browseConnect('garage'),
    resume: () => { if (!connectState?.resume) return; stopVoice(); connectState = connectState.resume; render(); },
  });
}
function snapshot() {
  return { app: HISTORY_APP, screen, trail, rewardOpen, mode, journey, gameRows, gameOffset, station, letterIndex,
    answered, currentFact, selectedTrain, selectedGalleryKana, selectedAlphabetKana, choices, hint, wrong, lastReward, traceState, connectState, fillState, wordState };
}
function recordHistory() {
  history.replaceState(snapshot(), '', rewardOpen ? '#reward' : screen === 'home' ? location.pathname + location.search : '#' + screen);
}
function changeKanaScript(script) {
  if (historyMoving || !['hiragana', 'katakana'].includes(script) || script === progress.script ||
    (screen === 'trace' && traceState?.rewardPending)) return;
  progress.script = script;
  if (screen === 'trace') {
    stopVoice();
    traceState = switchTraceScript(traceState, script);
  }
  save();
  render();
  root.querySelector('[data-action="kana-script"][aria-pressed="true"]')?.focus({ preventScroll: true });
  if (screen === 'trace' && !traceState.complete) speakTracePrompt();
}
function navigate(next, { replace = false } = {}) {
  cancelAdvance(); stopTrainReward(); stopVoice();
  const ancestor = trail.lastIndexOf(next);
  if (!replace && ancestor !== -1) {
    moveHistory(ancestor - trail.length);
    return;
  }
  if (!replace && next !== screen) {
    trail = [...trail, screen];
    history.pushState(null, '', '#' + next);
  }
  rewardOpen = false; screen = next; render(); window.scrollTo(0, 0);
}
function moveHistory(delta) {
  historyMoving = true;
  root.querySelectorAll('button').forEach(button => { button.disabled = true; });
  history.go(delta);
}
function restoreHistory(state) {
  const watchedReward=screen==='finish'&&rewardOpen&&state?.screen==='finish'&&!state?.rewardOpen?lastReward:null;
  cancelAdvance(); stopTrainReward(); stopVoice();
  if (state?.app !== HISTORY_APP) return;
  historyMoving = false;
  ({ screen, trail, rewardOpen, mode, journey, gameRows, gameOffset, station, letterIndex, answered,
    selectedTrain, selectedGalleryKana = 'あ', selectedAlphabetKana = null, choices, hint, wrong, lastReward } = state);
  if(watchedReward)lastReward=watchedReward;
  traceState = switchTraceScript(state.traceState || null, progress.script);
  // The current connection journey survives visiting home or other modes.
  connectState = screen === 'connect' ? (state.connectState || connectState) : (connectState || state.connectState || null);
  fillState = screen === 'fill' ? (state.fillState || fillState) : (fillState || state.fillState || null);
  wordState = screen === 'word' ? (state.wordState || wordState) : (wordState || state.wordState || null);
  wordState = restoreWordJourney(wordState, wordPreferences.choices);
  if (screen === 'connect' && connectState?.lockedUntil) connectState.lockedUntil = Math.min(connectState.lockedUntil, Date.now() + 1800);
  if (screen === 'trace' && !traceState) screen = 'home';
  if (screen === 'game') {
    currentFact = trainFacts(journey[station]).some(fact => fact.text === state.currentFact) ? state.currentFact : '';
    const count = mode === 'find' ? progress.findChoices : progress.level === 'match' ? 2 : 3;
    if (choices.length !== count) choices = makeChoices(quizTarget(journey[station], letterIndex), count, gameRows);
  }
  render(); window.scrollTo(0, 0);
  if (screen === 'trace' && traceState.rewardPending) scheduleTraceFinish();
  if (screen === 'game' && answered) advanceAfterNarration(speak(mode === 'find' ? currentFactText() : 'できたね！'), advance);
  if (['game','trace','connect','fill','word'].includes(screen)) preloadTrainReward();
  if (screen === 'finish' && rewardOpen) reward(true, true);
}
window.addEventListener('popstate', event => restoreHistory(event.state));
// A touch trace can suppress the next synthetic click on Android. Accept a
// short tap on the switch itself and let the normal click cover keyboard use.
let scriptTap;
root.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch' || !event.isPrimary) return;
  const button = event.target.closest('button[data-action="kana-script"]:enabled');
  scriptTap = button ? { id: event.pointerId, x: event.clientX, y: event.clientY, button } : null;
});
root.addEventListener('pointercancel', event => {
  if (scriptTap?.id === event.pointerId) scriptTap = null;
});
root.addEventListener('pointerup', event => {
  if (scriptTap?.id !== event.pointerId) return;
  const { x, y, button } = scriptTap;
  scriptTap = null;
  if (Math.hypot(event.clientX - x, event.clientY - y) <= 10 && button.contains(event.target))
    changeKanaScript(button.dataset.script);
});
root.addEventListener('click', e => {
  if (historyMoving) return;
  const button = e.target.closest('button[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (['start-word', 'start-fill', 'start-connect'].includes(action)) preloadTrainReward();
  if (action === 'install') return installApp();
  if (action === 'kana-script') return changeKanaScript(button.dataset.script);
  if (['home', 'collection', 'alphabet', 'settings', 'kana-library'].includes(action)) return navigate(action);
  if (action === 'gallery-kana') { selectedGalleryKana = button.dataset.letter; render(); return; }
  if (action === 'sound') {
    progress.sound = !progress.sound; save();
    if (!progress.sound) stopVoice();
    if (progress.sound && screen === 'fill' && fillState?.phase === 'answer') fillState.phase = 'intro';
    render();
    if (progress.sound) {
      unlockRewardAudio(true);
      if (screen === 'game' && answered) advanceAfterNarration(speak(mode === 'find' ? currentFactText() : 'できたね！'), advance);
      else if (!['fill', 'word'].includes(screen)) speak('おとが でるよ');
    }
  }
  if (action === 'voice-sample') { progress.sound = true; save(); render(); speak(VOICE_SAMPLE); }
  if (action === 'all-rows') { progress.rows = []; progress.journeyOffset = 0; save(); render(); }
  if (action === 'row') {
    const row = button.dataset.row;
    progress.rows = normalizeRows(progress.rows.includes(row) ? progress.rows.filter(r => r !== row) : [...progress.rows, row]);
    progress.journeyOffset = 0;
    save(); render();
  }
  if (action === 'start-trace') startTrace();
  if (action === 'start-word') {
    if (wordState?.finished) wordState = null;
    unlockRewardAudio(progress.sound); navigate('word');
  }
  if (action === 'start-find') start('find');
  if (action === 'start-fill') {
    if (fillState?.finished) fillState = null;
    unlockRewardAudio(progress.sound); navigate('fill');
  }
  if (action === 'start-connect') {
    if (connectState?.finished) connectState = null;
    else if (connectState?.resume) connectState = connectState.resume;
    navigate('connect');
  }
  if (action === 'listen') { if (!progress.sound) { progress.sound = true; save(); render(); } prompt(); }
  if (action === 'answer') answer(button.dataset.letter);
  if (action === 'hint') { hint = hintText(quizTarget(journey[station], letterIndex)); render(); prompt(); }
  if (action === 'next') advance();
  if (action === 'train') { selectedTrain = button.dataset.id; navigate('train'); speak(TRAINS.find(t => t.id === selectedTrain).name); }
  if (action === 'train-sound') speak(TRAINS.find(t => t.id === selectedTrain).name);
  if (action === 'train-play') start('find', selectedTrain);
  if (action === 'kana') {
    const c = button.dataset.letter; speak(c === 'ー' ? 'のばす おと' : c);
    document.querySelectorAll('[data-action="kana"]').forEach(b => b.classList.toggle('playing', b === button));
    const preview = document.querySelector('#preview-character');
    if (preview) {
      selectedAlphabetKana = c;
      preview.textContent = kana(c);
      document.querySelector('#preview-caption').textContent = alphabetCaption(c);
      recordHistory();
    }
  }
  if (action === 'reset' && window.confirm('図鑑・車庫の記録と完走回数を消しますか？')) {
    progress.stamps = []; progress.trips = 0; progress.journeyOffset = 0; progress.recentImages = {}; progress.imageDecks = {}; progress.recentFacts = {};
    connectGarage = []; connectState = null;
    wordState = null;
    fillState = null; fillPreferences.recent = {}; fillPreferences.completed = []; saveFill();
    try { storage.removeItem('train-connect-garage-v1'); } catch { connectSavingFailed = true; }
    save(); render();
  }
});
root.addEventListener('change', e => {
  if (e.target.name === 'level') { progress.level = e.target.value; save(); }
  if (e.target.name === 'find-choices') { progress.findChoices = Number(e.target.value) === 3 ? 3 : 2; save(); }
  if (e.target.name === 'find-compounds') { progress.findCompounds = e.target.value; save(); }
  if (e.target.name === 'fill-level') { fillPreferences.level = e.target.value; saveFill(); }
  if (e.target.name === 'fill-extras') { fillPreferences.extras = e.target.checked; saveFill(); }
  if (e.target.name === 'word-length') { wordPreferences.length = [2,3,4].includes(Number(e.target.value)) ? Number(e.target.value) : 2; saveWord(); }
  if (e.target.name === 'word-choices') { wordPreferences.choices = Number(e.target.value) === 4 ? 4 : 3; saveWord(); }
  if (e.target.name === 'word-auto') { wordPreferences.auto = e.target.checked; saveWord(); }
  if (e.target.name === 'fill-auto') { fillPreferences.auto = e.target.checked; saveFill(); }
});
if (history.state?.app === HISTORY_APP) restoreHistory(history.state);
else render();
