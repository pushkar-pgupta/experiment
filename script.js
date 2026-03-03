// ─── Imports ───────────────────────────────────────────────────────────────
import { initJsPsych } from "https://unpkg.com/jspsych@7.3.0/dist/jspsych.js";
import HtmlKeyboardResponsePlugin from "https://unpkg.com/@jspsych/plugin-html-keyboard-response@1.1.2/dist/index.js";
import SurveyHtmlFormPlugin from "https://unpkg.com/@jspsych/plugin-survey-html-form@1.0.0/dist/index.js";
import HtmlButtonResponsePlugin from "https://unpkg.com/@jspsych/plugin-html-button-response@1.1.2/dist/index.js";
import CallFunctionPlugin from "https://unpkg.com/@jspsych/plugin-call-function@1.1.2/dist/index.js";

// ─── Config ────────────────────────────────────────────────────────────────
const SUBMIT_URL =
  "https://script.google.com/macros/s/AKfycbxqMwZ_gQ9mRCm8R-GU13ny10yc-Dy1U_WpvhiH1I1RQPsm0-VcL6CN1ed_ArWv7ygB/exec";

const STROOP_PRACTICE_COUNT = 8;
const STROOP_MAIN_COUNT      = 40; // 20 congruent + 20 incongruent
const BART_PRACTICE_COUNT    = 3;
const BART_MAIN_COUNT        = 30;

// ─── State ─────────────────────────────────────────────────────────────────
const state = {
  participantId: generateId(),
  demographics:  {},
  stroopData:    [],
  bartData:      [],
  submitted:     false,
};

// ─── Helpers ───────────────────────────────────────────────────────────────
function generateId() {
  return "P" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}

function setProgress(pct) {
  const el = document.getElementById("progress-bar");
  if (el) el.style.width = pct + "%";
}

// ─── Stroop ────────────────────────────────────────────────────────────────
const COLORS = [
  { word: "RED",    color: "red",    key: "r", cssClass: "color-red"    },
  { word: "GREEN",  color: "green",  key: "g", cssClass: "color-green"  },
  { word: "BLUE",   color: "blue",   key: "b", cssClass: "color-blue"   },
  { word: "YELLOW", color: "yellow", key: "y", cssClass: "color-yellow" },
];

function generateStroopTrials(count, withFeedback = false, balanced = false) {
  const trials = [];
  if (balanced) {
    // 20 congruent + 20 incongruent
    const half = count / 2;
    for (let i = 0; i < half; i++) {
      const c = COLORS[i % COLORS.length];
      trials.push({ word: c.word, displayColor: c.color, cssClass: c.cssClass, correctKey: c.key, condition: "congruent" });
    }
    for (let i = 0; i < half; i++) {
      const wordColor = COLORS[i % COLORS.length];
      const inkColor  = COLORS[(i + 1 + Math.floor(i / COLORS.length)) % COLORS.length];
      trials.push({ word: wordColor.word, displayColor: inkColor.color, cssClass: inkColor.cssClass, correctKey: inkColor.key, condition: "incongruent" });
    }
  } else {
    for (let i = 0; i < count; i++) {
      const congruent = Math.random() < .5;
      const wordColor = COLORS[Math.floor(Math.random() * COLORS.length)];
      let inkColor = wordColor;
      if (!congruent) {
        const others = COLORS.filter(c => c !== wordColor);
        inkColor = others[Math.floor(Math.random() * others.length)];
      }
      trials.push({
        word: wordColor.word,
        displayColor: inkColor.color,
        cssClass: inkColor.cssClass,
        correctKey: inkColor.key,
        condition: congruent ? "congruent" : "incongruent",
      });
    }
  }
  // shuffle
  for (let i = trials.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [trials[i], trials[j]] = [trials[j], trials[i]];
  }
  return trials;
}

function calculateStroopScores(data) {
  const correct_congruent   = data.filter(t => t.condition === "congruent"   && t.correct);
  const correct_incongruent = data.filter(t => t.condition === "incongruent" && t.correct);
  const mean = arr => arr.length ? arr.reduce((a, b) => a + b.rt, 0) / arr.length : null;
  const meanCong   = mean(correct_congruent);
  const meanIncong = mean(correct_incongruent);
  return {
    mean_congruent_rt:   meanCong   !== null ? +meanCong.toFixed(2)   : null,
    mean_incongruent_rt: meanIncong !== null ? +meanIncong.toFixed(2) : null,
    interference_score:  (meanCong !== null && meanIncong !== null) ? +(meanIncong - meanCong).toFixed(2) : null,
    total_trials:        data.length,
    correct_trials:      data.filter(t => t.correct).length,
    accuracy_pct:        data.length ? +((data.filter(t => t.correct).length / data.length) * 100).toFixed(1) : 0,
  };
}

// ─── BART ──────────────────────────────────────────────────────────────────
function generateBART(count) {
  return Array.from({ length: count }, (_, i) => ({
    balloonId: i + 1,
    explosionThreshold: 4 + Math.floor(Math.random() * 24), // 4–27 pumps
    pumps: 0,
    exploded: false,
    banked: 0,
  }));
}

function calculateBARTScores(data) {
  const unexploded = data.filter(b => !b.exploded);
  const adjPumpScore = unexploded.length
    ? +(unexploded.reduce((s, b) => s + b.pumps, 0) / unexploded.length).toFixed(2)
    : 0;
  return {
    total_balloons:       data.length,
    total_explosions:     data.filter(b => b.exploded).length,
    total_banked_points:  data.reduce((s, b) => s + b.banked, 0),
    adjusted_pump_score:  adjPumpScore,
    mean_pumps_all:       data.length ? +(data.reduce((s, b) => s + b.pumps, 0) / data.length).toFixed(2) : 0,
  };
}

// ─── jsPsych Init ──────────────────────────────────────────────────────────
const jsPsych = initJsPsych({
  display_element: "jspsych-target",
  on_finish: () => {},
});

// ─── beforeunload guard ────────────────────────────────────────────────────
window.addEventListener("beforeunload", (e) => {
  if (!state.submitted) {
    e.preventDefault();
    e.returnValue = "Your data will be lost if you leave. Are you sure?";
    return e.returnValue;
  }
});

// ─── Timeline ──────────────────────────────────────────────────────────────
const timeline = [];

// ── 1. Consent ─────────────────────────────────────────────────────────────
timeline.push({
  type: SurveyHtmlFormPlugin,
  html: `
    <div class="card">
      <span class="section-label">Step 1 of 8</span>
      <h1>Informed Consent</h1>
      <div class="consent-scroll">
        <p><strong>Study Title:</strong> Cognitive Performance Under Environmental Stressors</p>
        <p><strong>Principal Investigator:</strong> Department of Cognitive Science</p>
        <p>You are being invited to participate in an online behavioral study examining cognitive performance. Your participation is entirely voluntary.</p>
        <p><strong>What you will do:</strong> Complete two computer-based tasks — a color-word naming task (Stroop) and a risk-taking task (BART). The session takes approximately 20–30 minutes.</p>
        <p><strong>Risks:</strong> There are no known risks. You may experience mild concentration effort typical of cognitive tasks.</p>
        <p><strong>Benefits:</strong> You will contribute to academic research on cognition and decision-making.</p>
        <p><strong>Confidentiality:</strong> All responses are anonymous. Data is stored in aggregate form only and cannot be linked to your identity.</p>
        <p><strong>Withdrawal:</strong> You may withdraw at any time by closing the browser window. Incomplete data will not be retained.</p>
        <p><strong>Contact:</strong> If you have questions, contact the research team at coglab@university.edu.</p>
        <p>By checking the box below, you confirm that you are 18 years of age or older, have read and understood this information, and voluntarily agree to participate.</p>
      </div>
      <div class="checkbox-group">
        <input type="checkbox" id="consent-check" name="consent" value="yes" required />
        <label for="consent-check">I have read the information above and I consent to participate in this study.</label>
      </div>
    </div>`,
  button_label: "Continue →",
  on_load: () => setProgress(5),
  on_finish: (data) => {
    if (!data.response?.consent) {
      // force restart — they somehow bypassed; jsPsych form required handles it
    }
  },
});

// ── 2. Demographics ─────────────────────────────────────────────────────────
timeline.push({
  type: SurveyHtmlFormPlugin,
  html: `
    <div class="card">
      <span class="section-label">Step 2 of 8</span>
      <h1>About You</h1>
      <p>Please answer the following questions. All responses are confidential.</p>
      <hr class="section-divider" />
      <div class="form-group">
        <label for="age">Age Group</label>
        <select name="age" id="age" required>
          <option value="">— select —</option>
          <option>18–24</option><option>25–34</option><option>35–44</option>
          <option>45–54</option><option>55–64</option><option>65+</option>
        </select>
      </div>
      <div class="form-group">
        <label for="gender">Gender</label>
        <select name="gender" id="gender" required>
          <option value="">— select —</option>
          <option>Male</option><option>Female</option>
          <option>Non-binary / Third gender</option>
          <option>Prefer to self-describe</option>
          <option>Prefer not to say</option>
        </select>
      </div>
      <div class="form-group">
        <label for="education">Education Level</label>
        <select name="education" id="education" required>
          <option value="">— select —</option>
          <option>Less than high school</option>
          <option>High school diploma / GED</option>
          <option>Some college</option>
          <option>Bachelor's degree</option>
          <option>Master's degree</option>
          <option>Doctoral degree</option>
          <option>Professional degree</option>
        </select>
      </div>
      <div class="form-group">
        <label for="aqi">Air Quality Index (AQI) Group</label>
        <select name="aqi_group" id="aqi" required>
          <option value="">— select —</option>
          <option value="High">High AQI (poor air quality area)</option>
          <option value="Low">Low AQI (good air quality area)</option>
        </select>
      </div>
    </div>`,
  button_label: "Continue →",
  on_load: () => setProgress(12),
  on_finish: (data) => {
    state.demographics = data.response;
  },
});

// ── 3. Stroop Instructions ──────────────────────────────────────────────────
timeline.push({
  type: HtmlButtonResponsePlugin,
  stimulus: `
    <div class="card">
      <span class="section-label">Step 3 of 8 — Task 1: Stroop</span>
      <h1>Color Naming Task</h1>
      <p>In this task, you will see <strong>color words</strong> printed in colored ink. Your job is to respond to the <em>ink color</em> — <strong>not</strong> the word itself.</p>
      <p>Use the following keyboard keys:</p>
      <div class="stroop-examples">
        <div class="stroop-ex-item">
          <kbd style="font-family:var(--mono);font-size:1.1rem;padding:.35rem .7rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;">R</kbd>
          <div class="stroop-ex-label">= Red</div>
        </div>
        <div class="stroop-ex-item">
          <kbd style="font-family:var(--mono);font-size:1.1rem;padding:.35rem .7rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;">G</kbd>
          <div class="stroop-ex-label">= Green</div>
        </div>
        <div class="stroop-ex-item">
          <kbd style="font-family:var(--mono);font-size:1.1rem;padding:.35rem .7rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;">B</kbd>
          <div class="stroop-ex-label">= Blue</div>
        </div>
        <div class="stroop-ex-item">
          <kbd style="font-family:var(--mono);font-size:1.1rem;padding:.35rem .7rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;">Y</kbd>
          <div class="stroop-ex-label">= Yellow</div>
        </div>
      </div>
      <hr class="section-divider" />
      <p>Example — what color is the ink?</p>
      <div class="stroop-examples">
        <div class="stroop-ex-item">
          <div class="stroop-ex-word color-blue">RED</div>
          <div class="stroop-ex-label">Press <strong>B</strong> (ink is blue)</div>
        </div>
        <div class="stroop-ex-item">
          <div class="stroop-ex-word color-green">GREEN</div>
          <div class="stroop-ex-label">Press <strong>G</strong> (ink is green)</div>
        </div>
        <div class="stroop-ex-item">
          <div class="stroop-ex-word color-red">YELLOW</div>
          <div class="stroop-ex-label">Press <strong>R</strong> (ink is red)</div>
        </div>
      </div>
      <p style="margin-top:1rem;">Respond as <strong>quickly and accurately</strong> as possible. First we'll do a short practice round with feedback.</p>
    </div>`,
  choices: ["Start Practice →"],
  on_load: () => setProgress(18),
});

// ── 4. Stroop Practice Block ────────────────────────────────────────────────
const stroopPracticeTrials = generateStroopTrials(STROOP_PRACTICE_COUNT, true);

const stroopPracticeBlock = stroopPracticeTrials.flatMap((t) => [
  // fixation
  {
    type: HtmlKeyboardResponsePlugin,
    stimulus: `<div class="stroop-container"><div style="font-size:2rem;color:var(--muted);">+</div></div>`,
    choices: "NO_KEYS",
    trial_duration: 400,
  },
  // stimulus
  {
    type: HtmlKeyboardResponsePlugin,
    stimulus: `<div class="stroop-container">
      <div class="stroop-word ${t.cssClass}">${t.word}</div>
      <div class="stroop-key-hint">
        <span class="key-chip"><kbd>R</kbd> Red</span>
        <span class="key-chip"><kbd>G</kbd> Green</span>
        <span class="key-chip"><kbd>B</kbd> Blue</span>
        <span class="key-chip"><kbd>Y</kbd> Yellow</span>
      </div>
    </div>`,
    choices: ["r", "g", "b", "y"],
    trial_duration: 3000,
    response_ends_trial: true,
    data: { phase: "practice", condition: t.condition, correctKey: t.key },
    on_finish: (data) => {
      data.correct = data.response === data.correctKey;
    },
  },
  // feedback
  {
    type: HtmlKeyboardResponsePlugin,
    stimulus: () => {
      const last = jsPsych.data.get().last(1).values()[0];
      if (!last.response) {
        return `<div class="feedback-display"><span class="feedback-incorrect">Too slow!</span></div>`;
      }
      return last.correct
        ? `<div class="feedback-display"><span class="feedback-correct">✓ Correct</span></div>`
        : `<div class="feedback-display"><span class="feedback-incorrect">✗ Incorrect</span></div>`;
    },
    choices: "NO_KEYS",
    trial_duration: 700,
  },
]);

timeline.push(...stroopPracticeBlock);

// ── 5. Stroop Main Task Intro ────────────────────────────────────────────────
timeline.push({
  type: HtmlButtonResponsePlugin,
  stimulus: `<div class="card">
    <h2>Practice complete.</h2>
    <p>Now the <strong>main task</strong> begins. There will be <strong>${STROOP_MAIN_COUNT} trials</strong>.</p>
    <p>No feedback will be provided. Respond as quickly and accurately as possible.</p>
    <p>Remember: respond to the <em>ink color</em>, not the word.</p>
  </div>`,
  choices: ["Begin Main Task →"],
  on_load: () => setProgress(28),
});

// ── 6. Stroop Main Task ──────────────────────────────────────────────────────
const stroopMainTrials = generateStroopTrials(STROOP_MAIN_COUNT, false, true);

const stroopMainBlock = stroopMainTrials.flatMap((t) => [
  {
    type: HtmlKeyboardResponsePlugin,
    stimulus: `<div class="stroop-container"><div style="font-size:2rem;color:var(--muted);">+</div></div>`,
    choices: "NO_KEYS",
    trial_duration: 350,
  },
  {
    type: HtmlKeyboardResponsePlugin,
    stimulus: `<div class="stroop-container">
      <div class="stroop-word ${t.cssClass}">${t.word}</div>
      <div class="stroop-key-hint">
        <span class="key-chip"><kbd>R</kbd> Red</span>
        <span class="key-chip"><kbd>G</kbd> Green</span>
        <span class="key-chip"><kbd>B</kbd> Blue</span>
        <span class="key-chip"><kbd>Y</kbd> Yellow</span>
      </div>
    </div>`,
    choices: ["r", "g", "b", "y"],
    trial_duration: 3000,
    response_ends_trial: true,
    data: { phase: "main", condition: t.condition, correctKey: t.key, word: t.word, inkColor: t.displayColor },
    on_finish: (data) => {
      data.correct = data.response === data.correctKey;
      state.stroopData.push({
        rt: data.rt,
        correct: data.correct,
        condition: data.condition,
        response: data.response,
        correctKey: data.correctKey,
        word: data.word,
        inkColor: data.inkColor,
      });
    },
  },
]);

timeline.push(...stroopMainBlock);

// ── 7. Break Screen ─────────────────────────────────────────────────────────
timeline.push({
  type: HtmlButtonResponsePlugin,
  stimulus: () => {
    const scores = calculateStroopScores(state.stroopData);
    return `<div class="card">
      <span class="section-label">Break</span>
      <h1>Task 1 Complete</h1>
      <p>Great work! Take a moment to rest before the next task.</p>
      <hr class="section-divider" />
      <div class="big-num">${scores.accuracy_pct}%</div>
      <p style="margin-top:.25rem;font-size:.8rem;color:var(--muted);">Accuracy on color-naming task</p>
      <hr class="section-divider" />
      <div class="stat-row"><span class="stat-key">Congruent RT (avg)</span><span class="stat-val">${scores.mean_congruent_rt ? scores.mean_congruent_rt + " ms" : "—"}</span></div>
      <div class="stat-row"><span class="stat-key">Incongruent RT (avg)</span><span class="stat-val">${scores.mean_incongruent_rt ? scores.mean_incongruent_rt + " ms" : "—"}</span></div>
      <div class="stat-row"><span class="stat-key">Interference Score</span><span class="stat-val">${scores.interference_score !== null ? scores.interference_score + " ms" : "—"}</span></div>
    </div>`;
  },
  choices: ["Continue to Task 2 →"],
  on_load: () => setProgress(55),
});

// ── 8. BART Instructions ────────────────────────────────────────────────────
timeline.push({
  type: HtmlButtonResponsePlugin,
  stimulus: `<div class="card">
    <span class="section-label">Step 6 of 8 — Task 2: BART</span>
    <h1>Balloon Analogue Risk Task</h1>
    <p>In this task, you will inflate a series of virtual balloons. Each pump earns you <strong>1 point</strong>, but the balloon may explode — and you'll lose those points.</p>
    <p>You decide when to stop and bank your earnings.</p>
    <hr class="section-divider" />
    <div class="stroop-examples" style="gap:3rem;">
      <div class="stroop-ex-item">
        <kbd style="font-family:var(--mono);font-size:1.3rem;padding:.5rem 1rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;">P</kbd>
        <div class="stroop-ex-label" style="margin-top:.5rem;">Pump balloon</div>
      </div>
      <div class="stroop-ex-item">
        <kbd style="font-family:var(--mono);font-size:1.3rem;padding:.5rem 1rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;">S</kbd>
        <div class="stroop-ex-label" style="margin-top:.5rem;">Stop &amp; bank</div>
      </div>
    </div>
    <hr class="section-divider" />
    <ul>
      <li>Each pump adds <strong>1 point</strong> to the balloon.</li>
      <li>Stopping (<strong>S</strong>) banks all pumped points permanently.</li>
      <li>If the balloon <strong>explodes</strong>, you lose all points for that balloon.</li>
      <li>Explosion risk <em>increases</em> with each pump.</li>
      <li>There are ${BART_MAIN_COUNT} balloons in total.</li>
    </ul>
    <p>We'll start with a <strong>practice round</strong> of ${BART_PRACTICE_COUNT} balloons.</p>
  </div>`,
  choices: ["Start Practice →"],
  on_load: () => setProgress(58),
});

// ── 9. BART Practice ────────────────────────────────────────────────────────
const bartPracticeSet = generateBART(BART_PRACTICE_COUNT);

function buildBARTTrial(balloonObj, isPractice) {
  return {
    type: HtmlKeyboardResponsePlugin,
    stimulus: buildBalloonHTML(balloonObj, isPractice),
    choices: ["p", "s"],
    response_ends_trial: false,
    on_load: () => {
      const b = balloonObj;
      b.pumps = 0;
      b.exploded = false;
      b.banked = 0;
      refreshBalloonDisplay(b, isPractice);
    },
    loop_function: () => true, // we manage this via custom logic in on_start
    // We use a custom approach: render once, then handle keypresses manually
    // Actually, jsPsych html-keyboard-response captures one key.
    // We'll use the CallFunction plugin to build an interactive loop instead.
  };
}

// Build BART as custom interactive trial using CallFunctionPlugin + manual DOM
function buildBART_block(balloonSet, isPractice, afterBlock) {
  const trials = [];
  for (let i = 0; i < balloonSet.length; i++) {
    trials.push({
      type: CallFunctionPlugin,
      async: true,
      func: (done) => {
        const b = balloonSet[i];
        b.pumps = 0;
        b.exploded = false;
        b.banked = 0;

        const container = document.getElementById("jspsych-target");
        renderBalloon(container, b, isPractice, () => done());
      },
    });
  }
  return trials;
}

function renderBalloon(container, b, isPractice, onDone) {
  const maxSize = 180;
  const baseSize = 60;

  function getSize() {
    return Math.min(baseSize + b.pumps * 8, maxSize);
  }

  function draw() {
    const sz = getSize();
    const hue = isPractice ? 200 : 12; // blue for practice, orange/red for main
    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;min-height:calc(100vh - 52px);">
        <div class="card" style="text-align:center;padding:2.5rem 3rem;min-width:360px;">
          <span class="section-label">${isPractice ? "Practice" : "Main Task"} — Balloon ${b.balloonId}</span>
          <div style="height:200px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:.5rem;">
            <svg width="${sz}" height="${sz}" viewBox="0 0 100 110" style="transition:all .2s cubic-bezier(.34,1.56,.64,1);">
              <ellipse cx="50" cy="48" rx="45" ry="42" fill="hsl(${hue},80%,58%)" opacity=".9"/>
              <ellipse cx="38" cy="30" rx="12" ry="8" fill="white" opacity=".25"/>
              <line x1="50" y1="90" x2="50" y2="108" stroke="#999" stroke-width="1.5"/>
              <polygon points="45,90 55,90 50,100" fill="#999"/>
            </svg>
          </div>
          <div class="balloon-count">
            Pumps: <strong>${b.pumps}</strong> &nbsp;·&nbsp; Potential: <strong>${b.pumps} pts</strong>
          </div>
          <div class="bart-btns">
            <button id="bart-pump" class="btn btn-accent" ${b.pumps >= 32 ? "disabled" : ""}>
              <kbd style="font-size:.75rem;padding:.1rem .35rem;background:rgba(255,255,255,.2);border-radius:2px;border:1px solid rgba(255,255,255,.3);">P</kbd>
              Pump
            </button>
            <button id="bart-stop" class="btn btn-outline">
              <kbd style="font-size:.75rem;padding:.1rem .35rem;background:var(--bg);border-radius:2px;border:1px solid var(--border);">S</kbd>
              Stop &amp; Bank
            </button>
          </div>
          <div class="bart-score">
            ${isPractice ? "Practice balloon — no points counted" : `Total banked: <span>${b._totalBanked || 0} pts</span>`}
          </div>
        </div>
      </div>`;

    document.getElementById("bart-pump").addEventListener("click", pump);
    document.getElementById("bart-stop").addEventListener("click", stop);
  }

  function pump() {
    b.pumps++;
    // explosion check
    if (b.pumps >= b.explosionThreshold) {
      b.exploded = true;
      explode();
      return;
    }
    draw();
  }

  function stop() {
    b.banked = b.pumps;
    if (!isPractice) {
      b._totalBanked = (b._totalBanked || 0) + b.banked;
      state.bartData.push({ balloonId: b.balloonId, pumps: b.pumps, exploded: false, banked: b.banked });
    }
    showBanked();
  }

  function explode() {
    if (!isPractice) {
      state.bartData.push({ balloonId: b.balloonId, pumps: b.pumps, exploded: true, banked: 0 });
    }
    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;min-height:calc(100vh - 52px);">
        <div class="card" style="text-align:center;padding:3rem;">
          <div class="explosion-msg">💥 Pop!</div>
          <p style="margin-top:1rem;">The balloon exploded. No points this round.</p>
        </div>
      </div>`;
    setTimeout(onDone, 1200);
  }

  function showBanked() {
    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;min-height:calc(100vh - 52px);">
        <div class="card" style="text-align:center;padding:3rem;">
          <div class="big-num">+${b.banked}</div>
          <p style="margin-top:.5rem;">Points banked!</p>
        </div>
      </div>`;
    setTimeout(onDone, 1000);
  }

  // keyboard support
  const keyHandler = (e) => {
    if (e.key === "p" || e.key === "P") { document.getElementById("bart-pump")?.click(); }
    if (e.key === "s" || e.key === "S") { document.getElementById("bart-stop")?.click(); }
  };
  document.addEventListener("keydown", keyHandler);
  const origDone = onDone;
  onDone = () => { document.removeEventListener("keydown", keyHandler); origDone(); };

  draw();
}

// Assemble BART practice
const bartPracticeBlock = buildBART_block(bartPracticeSet, true);
timeline.push(...bartPracticeBlock);

// ── 10. BART Main Task Intro ─────────────────────────────────────────────────
timeline.push({
  type: HtmlButtonResponsePlugin,
  stimulus: `<div class="card">
    <h2>Practice complete.</h2>
    <p>Now the <strong>main task</strong> begins. There are <strong>${BART_MAIN_COUNT} balloons</strong>.</p>
    <p>Your points will be counted. Make strategic decisions about when to stop.</p>
  </div>`,
  choices: ["Begin Main Task →"],
  on_load: () => setProgress(65),
});

// ── 11. BART Main Task ───────────────────────────────────────────────────────
const bartMainSet = generateBART(BART_MAIN_COUNT);
// attach running total tracker
bartMainSet.forEach(b => { b._totalBanked = 0; });

const bartMainBlock = buildBART_block(bartMainSet, false);
timeline.push(...bartMainBlock);

// ── 12. Debrief + Submission ─────────────────────────────────────────────────
timeline.push({
  type: CallFunctionPlugin,
  async: true,
  func: (done) => {
    setProgress(90);
    const stroopScores = calculateStroopScores(state.stroopData);
    const bartScores   = calculateBARTScores(state.bartData);

    const container = document.getElementById("jspsych-target");
    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;min-height:calc(100vh - 52px);">
        <div class="card" style="max-width:620px;">
          <span class="section-label">Step 8 of 8 — Debrief</span>
          <h1>Thank You!</h1>
          <p>You've completed both tasks. Here is a brief summary of the study's purpose.</p>
          <hr class="section-divider" />
          <h2 style="font-size:1.1rem;margin-bottom:.6rem;">About This Study</h2>
          <p>This study examined how <strong>environmental air quality</strong> may be associated with cognitive performance and risk-taking behavior. The Stroop task measured executive function and cognitive control, while the BART measured risk propensity and decision-making under uncertainty.</p>
          <hr class="section-divider" />
          <h2 style="font-size:1rem;margin-bottom:.75rem;">Your Results</h2>
          <div class="stat-row"><span class="stat-key">Stroop Accuracy</span><span class="stat-val">${stroopScores.accuracy_pct}%</span></div>
          <div class="stat-row"><span class="stat-key">Interference Score</span><span class="stat-val">${stroopScores.interference_score !== null ? stroopScores.interference_score + " ms" : "—"}</span></div>
          <div class="stat-row"><span class="stat-key">BART Points Banked</span><span class="stat-val">${bartScores.total_banked_points}</span></div>
          <div class="stat-row"><span class="stat-key">Adjusted Pump Score</span><span class="stat-val">${bartScores.adjusted_pump_score}</span></div>
          <hr class="section-divider" />
          <p style="font-size:.8rem;">Questions or concerns? Contact coglab@university.edu</p>
          <button class="btn btn-accent" id="submit-btn" style="margin-top:1.25rem;width:100%;justify-content:center;">
            Submit &amp; Finish
          </button>
        </div>
      </div>`;

    document.getElementById("submit-btn").addEventListener("click", async () => {
      if (state.submitted) return;
      state.submitted = true;
      setProgress(95);

      // Show submitting
      container.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:center;min-height:calc(100vh - 52px);">
          <div class="card" style="text-align:center;padding:3rem;">
            <div class="submitting-screen">
              <div class="spinner"></div>
              <p style="color:var(--muted);">Submitting data…</p>
            </div>
          </div>
        </div>`;

      const payload = {
        participant_id: state.participantId,
        timestamp:      new Date().toISOString(),
        demographics:   state.demographics,
        stroop_summary: stroopScores,
        bart_summary:   bartScores,
        raw_data: {
          stroop: state.stroopData,
          bart:   state.bartData,
        },
      };

      try {
        const resp = await fetch(SUBMIT_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          mode: "no-cors", // GAS requires no-cors
        });
        showSuccess(container);
      } catch (err) {
        showError(container, err, payload, done);
        return;
      }

      showSuccess(container);
      setProgress(100);
      window.removeEventListener("beforeunload", () => {});
      done();
    });
  },
});

function showSuccess(container) {
  setProgress(100);
  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;min-height:calc(100vh - 52px);">
      <div class="card" style="text-align:center;padding:3rem;max-width:480px;">
        <div class="success-icon">✓</div>
        <h1 style="font-family:var(--serif);margin-bottom:.75rem;">All done!</h1>
        <p>Your responses have been recorded. Thank you for contributing to cognitive science research.</p>
        <p style="font-size:.8rem;margin-top:1.5rem;color:var(--muted);">You may now close this window.</p>
      </div>
    </div>`;
}

function showError(container, err, payload, done) {
  console.error("Submission error:", err);
  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;min-height:calc(100vh - 52px);">
      <div class="card" style="max-width:520px;">
        <h2 style="color:var(--incorrect);">Submission Issue</h2>
        <p>There was a problem submitting your data. Please copy the text below and email it to coglab@university.edu.</p>
        <textarea style="width:100%;height:140px;font-family:var(--mono);font-size:.7rem;padding:.75rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;margin-top:.75rem;">${JSON.stringify(payload)}</textarea>
        <button class="btn" style="margin-top:.75rem;" onclick="this.closest('.card').querySelector('textarea').select();document.execCommand('copy');this.textContent='Copied!'">Copy Data</button>
      </div>
    </div>`;
  done(); // allow completion
}

// ─── Run ───────────────────────────────────────────────────────────────────
jsPsych.run(timeline);
