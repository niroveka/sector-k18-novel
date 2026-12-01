document.addEventListener("DOMContentLoaded", () => {
  const DATA = window.STORY_DATA;
  let state = {
    role: "girl",
    heroName: "Алиса",
    partnerName: "Максим",
    partnerAcc: "Максима",
    showHints: false,
    energy: 30,
    logic: 0,
    intuition: 0,
    romance: 0,
    hasStabilizer: false,
    currentSceneId: "girl_1",
    lineIndex: 0,
    history: [],
    log: [],
    audioEnabled: true
  };

  let currentAudio = null;
  let currentTrack = "";
  let activeSFX = [];
  let qteInterval = null;
  let statToastTimeout = null;

  const MUSIC_MAP = {
    ambient_observatory: "audio/music_calm.mp3",
    ambient_winter: "audio/music_calm.mp3",
    mystery_pulse: "audio/music_mystery.mp3",
    mystery_dk: "audio/music_dk_projector.mp3",
    danger_tick: "audio/music_danger.mp3",
    climax_aurora: "audio/music_climax.mp3",
    romance_hope: "audio/music_romance_hope.mp3"
  };

  function playSensorBeep() {
    if (!state.audioEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const actx = new AudioCtx();
      [0, 0.35, 0.7].forEach(offset => {
        const osc = actx.createOscillator();
        const gain = actx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1180, actx.currentTime + offset);
        gain.gain.setValueAtTime(0.08, actx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + offset + 0.16);
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.start(actx.currentTime + offset);
        osc.stop(actx.currentTime + offset + 0.18);
      });
    } catch (e) {}
  }

  function resolveImage(basePath, callback) {
    if (!basePath) return;
    const exts = [".png", ".jpg", ".jpeg", ".webp"];
    let idx = 0;
    function tryNext() {
      if (idx >= exts.length) { callback(null); return; }
      const url = basePath + exts[idx++];
      const img = new Image();
      img.onload = () => callback(url);
      img.onerror = tryNext;
      img.src = url;
    }
    tryNext();
  }

  function stopAllAudioFast() {
    activeSFX.forEach(s => {
      const f = setInterval(() => {
        if (s.volume > 0.08) s.volume = Math.max(0, s.volume - 0.08);
        else { clearInterval(f); s.pause(); }
      }, 25);
    });
    activeSFX = [];
  }

  function fadeOutAndStop(audioObj) {
    if (!audioObj) return;
    const step = setInterval(() => {
      if (audioObj.volume > 0.06) audioObj.volume = Math.max(0, audioObj.volume - 0.06);
      else { clearInterval(step); audioObj.pause(); }
    }, 30);
  }

  function playMusic(key) {
    if (!state.audioEnabled || !key) return;
    const src = MUSIC_MAP[key] || "audio/music_calm.mp3";
    if (currentTrack === src && currentAudio) return;

    fadeOutAndStop(currentAudio);
    const audio = new Audio(src);
    audio.loop = true;
    audio.volume = 0.0;
    audio.play().then(() => {
      const targetVol = 0.45;
      const fadeIn = setInterval(() => {
        if (audio.volume < targetVol - 0.05) audio.volume = Math.min(targetVol, audio.volume + 0.05);
        else { audio.volume = targetVol; clearInterval(fadeIn); }
      }, 45);
    }).catch(() => {});
    currentAudio = audio;
    currentTrack = src;
  }

  function playSFX(name, vol = 0.65, maxDurationMs = 4000) {
    if (!state.audioEnabled) return;
    const sfx = new Audio(`audio/${name}.mp3`);
    sfx.volume = vol;
    sfx.play().catch(() => {});
    activeSFX.push(sfx);
    setTimeout(() => {
      const fade = setInterval(() => {
        if (sfx.volume > 0.08) sfx.volume = Math.max(0, sfx.volume - 0.08);
        else { clearInterval(fade); sfx.pause(); }
      }, 35);
    }, maxDurationMs);
  }

  function showStatToast(effect) {
    if (!effect) return;
    const parts = [];
    if (effect.energy) parts.push(`${effect.energy > 0 ? "+" : ""}${effect.energy} Энергия`);
    if (effect.logic) parts.push(`${effect.logic > 0 ? "+" : ""}${effect.logic} Логика`);
    if (effect.intuition) parts.push(`${effect.intuition > 0 ? "+" : ""}${effect.intuition} Интуиция`);
    if (effect.romance) parts.push(`${effect.romance > 0 ? "+" : ""}${effect.romance} Связь`);
    if (parts.length === 0) return;

    const pill = document.getElementById("stat-toast-pill");
    pill.textContent = parts.join("  •  ");
    pill.classList.remove("hidden");
    clearTimeout(statToastTimeout);
    statToastTimeout = setTimeout(() => pill.classList.add("hidden"), 2600);
  }

  function showToast(tag, title, text) {
    document.getElementById("toast-tag").textContent = tag;
    document.getElementById("toast-title").textContent = title;
    document.getElementById("toast-text").textContent = text;
    document.getElementById("modal-toast").classList.remove("hidden");
  }

  function openItemModal(itemBasePath) {
    resolveImage(itemBasePath, (itemUrl) => {
      if (itemUrl) {
        document.getElementById("item-img").src = itemUrl;
        document.getElementById("item-modal").classList.remove("hidden");
      }
    });
  }

  function triggerFlash() {
    const flash = document.getElementById("flash-overlay");
    flash.classList.add("active");
    setTimeout(() => flash.classList.remove("active"), 260);
  }

  function formatText(str) {
    if (!str) return "";
    const isGirl = state.role === "girl";
    return str
      .replaceAll("{HERO}", state.heroName)
      .replaceAll("{PARTNER}", state.partnerName)
      .replaceAll("{PARTNER_ACC}", state.partnerAcc)
      .replaceAll("{HERO_A}", isGirl ? "а" : "")
      .replaceAll("{HERO_ONE}", isGirl ? "одна" : "один");
  }

  const canvas = document.getElementById("snow-canvas");
  const ctx = canvas.getContext("2d");
  let flakes = [];
  function resizeSnow() {
    const container = document.getElementById("game-container");
    canvas.width = container.clientWidth || window.innerWidth;
    canvas.height = container.clientHeight || window.innerHeight;
    flakes = Array.from({ length: 85 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: Math.random() * 2.2 + 0.8,
      s: Math.random() * 1.1 + 0.4
    }));
  }
  window.addEventListener("resize", resizeSnow);
  setTimeout(resizeSnow, 50);

  function drawSnow() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(226, 232, 240, 0.7)";
    ctx.beginPath();
    for (const f of flakes) {
      ctx.moveTo(f.x, f.y);
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      f.y += f.s;
      f.x += Math.sin(f.y * 0.012) * 0.45;
      if (f.y > canvas.height) { f.y = -5; f.x = Math.random() * canvas.width; }
    }
    ctx.fill();
    requestAnimationFrame(drawSnow);
  }
  drawSnow();
  const nameInput = document.getElementById("hero-name-input");
  function updateHeroCarousel() {
    const isGirl = state.role === "girl";
    document.getElementById("carousel-role-badge").textContent = isGirl ? "СТУДЕНТКА ОмГПУ" : "ИНЖЕНЕР-МЕХАНИК";
    document.getElementById("carousel-role-desc").textContent = isGirl
      ? "Живёт в новостройке напротив квартала. Зафиксировала аномальный импульс в планетарии вуза."
      : "Работает на реконструкции квартала. Обнаружил утечку тока у заброшенного ДК.";
    document.getElementById("dot-girl").classList.toggle("active", isGirl);
    document.getElementById("dot-boy").classList.toggle("active", !isGirl);
    nameInput.value = isGirl ? "Алиса" : "Максим";

    const previewPrefix = isGirl ? "images/hero_girl_smile" : "images/hero_boy_smile";
    resolveImage(previewPrefix, (url) => {
      if (url) document.getElementById("carousel-hero-img").src = url;
    });
  }

  document.getElementById("btn-prev-hero").onclick = () => {
    playSFX("sfx_click", 0.4, 600);
    state.role = state.role === "girl" ? "boy" : "girl";
    updateHeroCarousel();
  };
  document.getElementById("btn-next-hero").onclick = () => {
    playSFX("sfx_click", 0.4, 600);
    state.role = state.role === "girl" ? "boy" : "girl";
    updateHeroCarousel();
  };

  // Экран 0 (Предыстория) -> Экран 1 (Выбор героя) -> Экран 2 (Дисклеймер) -> Игра
  document.getElementById("disclaimer-text").textContent = DATA.disclaimer;
  document.getElementById("btn-to-setup").onclick = () => {
    playSFX("sfx_click", 0.45, 600);
    playMusic("ambient_winter");
    document.getElementById("screen-intro").classList.remove("active");
    document.getElementById("screen-setup").classList.add("active");
    updateHeroCarousel();
    resizeSnow();
  };

  document.getElementById("btn-to-disclaimer").onclick = () => {
    playSFX("sfx_click", 0.45, 600);
    document.getElementById("screen-setup").classList.remove("active");
    document.getElementById("screen-disclaimer").classList.add("active");
  };

  document.getElementById("btn-start-game").onclick = () => {
    playSFX("sfx_click", 0.5, 600);
    const rawName = nameInput.value.trim();
    state.showHints = document.getElementById("toggle-hints").checked;

    if (state.role === "girl") {
      state.heroName = rawName || "Алиса";
      state.partnerName = "Максим";
      state.partnerAcc = "Максима";
      state.currentSceneId = "girl_1";
    } else {
      state.heroName = rawName || "Максим";
      state.partnerName = "Алиса";
      state.partnerAcc = "Алису";
      state.currentSceneId = "boy_1";
    }
    state.energy = 30;
    state.logic = 0;
    state.intuition = 0;
    state.romance = 0;
    state.hasStabilizer = false;
    state.history = [];
    state.log = [`Начало истории: ${state.heroName} (${state.role === "girl" ? "Студентка ОмГПУ" : "Инженер-механик"}).`];

    document.getElementById("screen-disclaimer").classList.remove("active");
    resizeSnow();
    loadScene(state.currentSceneId);
  };

  function updateHUD(chapter) {
    document.getElementById("stat-energy").textContent = state.energy;
    document.getElementById("stat-logic").textContent = state.logic;
    document.getElementById("stat-intuition").textContent = state.intuition;
    document.getElementById("stat-romance").textContent = state.romance;
    document.getElementById("hud-chapter").textContent = chapter || "";
    document.getElementById("btn-rewind").disabled = state.history.length === 0;
  }

  function loadScene(sceneId) {
    clearInterval(qteInterval);
    stopAllAudioFast();
    document.getElementById("qte-bar-wrap").classList.add("hidden");

    if (sceneId === "check_quarrel") {
      sceneId = state.romance < 0 ? "quarrel_scene" : "factory_1";
    }
    if (sceneId === "check_normal_end") {
      sceneId = (state.logic >= 3 && state.romance >= 0) ? "final_3" : "final_5";
    }

    const scene = DATA.scenes[sceneId];
    if (!scene) return;
    state.currentSceneId = sceneId;
    state.lineIndex = 0;

    if (scene.effectOnEnter) {
      state.energy = Math.max(0, state.energy + (scene.effectOnEnter.energy || 0));
      showStatToast(scene.effectOnEnter);
    }

    if (scene.snow) canvas.classList.remove("hidden-snow");
    else canvas.classList.add("hidden-snow");

    const glowEl = document.getElementById("rotunda-glow");
    if (scene.rotundaGlow) glowEl.classList.remove("hidden");
    else glowEl.classList.add("hidden");

    playMusic(scene.music);
    updateHUD(scene.chapter);

    if (sceneId === "girl_1") {
      setTimeout(playSensorBeep, 500);
    } else if (sceneId === "qte_lamp_fail") {
      triggerFlash();
      playSFX("sfx_lamp_buzz", 0.8, 3000);
    } else if (sceneId === "dk_enter" || sceneId === "dk_screen") {
      playSFX("sfx_projector", 0.5, 4500);
    } else if (sceneId === "factory_1") {
      playSFX("sfx_recorder", 0.55, 4500);
    } else if (sceneId === "qte_guard") {
      playSFX("sfx_footsteps", 0.75, 5000);
    } else if (sceneId === "rotunda_1") {
      playSFX("sfx_wind", 0.45, 5000);
      setTimeout(() => playSFX("sfx_anomaly", 0.6, 6000), 800);
    }

    const bgLayer = document.getElementById("bg-layer");
    const overlayLayer = document.getElementById("bg-overlay-layer");
    bgLayer.classList.remove("zooming");
    void bgLayer.offsetWidth;
    resolveImage(scene.bg, (url) => {
      bgLayer.style.backgroundImage = url ? `url('${url}')` : `linear-gradient(135deg, #0b111e, #1e293b)`;
      bgLayer.classList.add("zooming");
    });

    overlayLayer.classList.remove("visible");
    if (scene.bgSwitchTo) {
      resolveImage(scene.bgSwitchTo, (url2) => {
        if (url2) {
          overlayLayer.style.backgroundImage = `url('${url2}')`;
          setTimeout(() => {
            triggerFlash();
            playSFX("sfx_lamp_buzz", 0.7, 3500);
            overlayLayer.classList.add("visible");
          }, 900);
        }
      });
    }

    if (scene.item) {
      openItemModal(scene.item);
    }

    const cgLayer = document.getElementById("cg-layer");
    const wrapper = document.getElementById("dialogue-wrapper");
    cgLayer.classList.add("hidden");

    if (scene.cg) {
      // На время вспышки фона и открытия кат-сцены скрываем диалоги и портреты, чтобы не было наложения
      wrapper.classList.add("hidden");
      document.getElementById("char-left-box").classList.add("out-left");
      document.getElementById("char-right-box").classList.add("out-right");

      const delayCg = scene.bgSwitchTo ? 2200 : 0;
      setTimeout(() => {
        resolveImage(scene.cg, (cgUrl) => {
          if (cgUrl) {
            cgLayer.style.backgroundImage = `url('${cgUrl}')`;
            document.getElementById("cg-caption-text").textContent = formatText(scene.cgCaption || scene.logEntry || "");
            cgLayer.classList.remove("hidden");
          } else {
            renderCurrentLine();
          }
        });
      }, delayCg);
    } else {
      renderCurrentLine();
    }
}

  function renderCurrentLine() {
    const scene = DATA.scenes[state.currentSceneId];
    const lines = scene.lines || [];
    const currentLine = lines[state.lineIndex] || lines[lines.length - 1];
    const isLastLine = state.lineIndex >= lines.length - 1;

    const wrapper = document.getElementById("dialogue-wrapper");
    wrapper.classList.remove("hidden", "align-left", "align-right", "align-center");

    const speaker = formatText(currentLine.speaker);
    const speakerEl = document.getElementById("speaker-name");
    speakerEl.textContent = speaker;
    speakerEl.className = "speaker-name" + (currentLine.isGuard ? " danger" : (currentLine.speaker === "Рассказчик" ? " narrator" : (currentLine.side === "right" ? " partner" : "")));

    const textEl = document.getElementById("dialogue-text");
    textEl.textContent = formatText(currentLine.text);
    textEl.className = "dialogue-text" + (currentLine.italic ? " italic-text" : "");

    document.getElementById("click-hint").style.display = isLastLine ? "none" : "inline";

    const dBox = document.getElementById("dialogue-box");
    dBox.classList.toggle("no-click", isLastLine);

    const isNarrator = currentLine.speaker === "Рассказчик";
    if (isNarrator || (scene.isEnding && isLastLine)) {
      wrapper.classList.add("align-center");
    } else if (!isLastLine && currentLine.side === "right") {
      wrapper.classList.add("align-right");
    } else {
      wrapper.classList.add("align-left");
    }

    const leftBox = document.getElementById("char-left-box");
    const rightBox = document.getElementById("char-right-box");
    const leftSprite = document.getElementById("char-left-sprite");
    const rightSprite = document.getElementById("char-right-sprite");

    rightBox.classList.toggle("guard-scale", Boolean(currentLine.isGuard));

    const heroPrefix = state.role === "girl" ? "hero_girl" : "hero_boy";
    const partnerPrefix = state.role === "girl" ? "hero_boy" : "hero_girl";

    const showLeft = !isNarrator && (isLastLine || currentLine.side === "left");
    const showRight = !isNarrator && !isLastLine && currentLine.side === "right";

    if (showLeft) {
      const leftEmo = currentLine.side === "left" ? (currentLine.emotion || "thoughtful") : "thoughtful";
      resolveImage(`images/${heroPrefix}_${leftEmo}`, (url) => {
        if (url) {
          leftSprite.innerHTML = "";
          leftSprite.style.backgroundImage = `url('${url}')`;
          leftBox.classList.remove("out-left");
        } else {
          leftBox.classList.add("out-left");
        }
      });
    } else {
      leftBox.classList.add("out-left");
    }

    if (showRight) {
      if (currentLine.isGuard) {
        resolveImage("images/guard_silhouette", (gUrl) => {
          if (gUrl) {
            rightSprite.innerHTML = "";
            rightSprite.style.backgroundImage = `url('${gUrl}')`;
            rightBox.classList.remove("out-right");
          } else {
            rightBox.classList.add("out-right");
          }
        });
      } else if (currentLine.isGhost) {
        rightBox.classList.add("out-right");
      } else {
        const rightEmo = currentLine.emotion || "thoughtful";
        resolveImage(`images/${partnerPrefix}_${rightEmo}`, (url) => {
          if (url) {
            rightSprite.innerHTML = "";
            rightSprite.style.backgroundImage = `url('${url}')`;
            rightBox.classList.remove("out-right");
          } else {
            rightBox.classList.add("out-right");
          }
        });
      }
    } else {
      rightBox.classList.add("out-right");
    }
    const endBanner = document.getElementById("ending-banner");
    const choicesBox = document.getElementById("choices-box");
    choicesBox.innerHTML = "";

    if (!isLastLine) {
      endBanner.classList.add("hidden");
      return;
    }

    if (scene.isEnding) {
      endBanner.textContent = scene.endingNumber;
      endBanner.classList.remove("hidden");
      if (scene.logEntry && !state.log.includes(scene.logEntry)) state.log.push(scene.logEntry);

      const restartBtn = document.createElement("button");
      restartBtn.className = "choice-btn premium";
      restartBtn.textContent = "Начать историю заново";
      restartBtn.onclick = () => location.reload();
      choicesBox.appendChild(restartBtn);
      return;
    }

    endBanner.classList.add("hidden");

    scene.choices.forEach(ch => {
      const btn = document.createElement("button");
      btn.className = "choice-btn" + (ch.cost ? " premium" : "");
      let label = formatText(ch.text);

      // На платных кнопках всегда явно показываем стоимость в молниях
      if (ch.cost) {
        label += ` (-${ch.cost} ⚡)`;
      }

      // Если включён переключатель подсказок — добавляем эффекты и условия
      if (state.showHints) {
        const h = [];
        if (ch.effect) {
          if (ch.effect.energy && ch.effect.energy > 0) h.push(`+${ch.effect.energy} ⚡`);
          if (ch.effect.logic) h.push(`${ch.effect.logic > 0 ? "+" : ""}${ch.effect.logic} Логика`);
          if (ch.effect.intuition) h.push(`${ch.effect.intuition > 0 ? "+" : ""}${ch.effect.intuition} Интуиция`);
          if (ch.effect.romance) h.push(`${ch.effect.romance > 0 ? "+" : ""}${ch.effect.romance} Связь`);
        }
        if (ch.condition === "stabilizer") h.push("нужен самописец");
        if (ch.condition === "high_intuition") h.push("Интуиция ≥ 3");
        if (ch.condition === "romance") h.push("Связь ≥ 2");
        if (h.length > 0) label += ` [${h.join(", ")}]`;
      }
      btn.textContent = label;

    let lockedReason = "";
    if (ch.cost && state.energy < ch.cost) lockedReason = ` (недостаточно энергии: нужно ${ch.cost})`;
    if (ch.condition === "stabilizer" && !state.hasStabilizer) lockedReason = " (нужен настроенный самописец)";
    if (ch.condition === "high_intuition" && state.intuition < 3) lockedReason = " (нужна Интуиция ≥ 3)";
    if (ch.condition === "romance" && state.romance < 2) lockedReason = " (нужна Связь ≥ 2)";

      if (lockedReason) {
        btn.disabled = true;
        btn.textContent += lockedReason;
      }

      btn.onclick = (e) => {
        e.stopPropagation();
        playSFX("sfx_click", 0.5, 600);
        clearInterval(qteInterval);
        state.history.push(JSON.parse(JSON.stringify(state)));
        if (scene.logEntry) state.log.push(formatText(scene.logEntry));

        if (ch.effect) {
          state.energy = Math.max(0, state.energy + (ch.effect.energy || 0));
          state.logic += (ch.effect.logic || 0);
          state.intuition += (ch.effect.intuition || 0);
          state.romance += (ch.effect.romance || 0);
          if (ch.effect.hasStabilizer) state.hasStabilizer = true;
          showStatToast(ch.effect);
        }
        if (ch.item) {
          openItemModal(ch.item);
        }
        loadScene(ch.next);
      };
      choicesBox.appendChild(btn);
    });

    if (scene.timer) {
      const wrap = document.getElementById("qte-bar-wrap");
      const fill = document.getElementById("qte-fill");
      const secEl = document.getElementById("qte-sec");
      wrap.classList.remove("hidden");
      let totalMs = scene.timer * 1000;
      let leftMs = totalMs;
      fill.style.width = "100%";
      secEl.textContent = scene.timer;

      qteInterval = setInterval(() => {
        leftMs -= 100;
        fill.style.width = Math.max(0, (leftMs / totalMs) * 100) + "%";
        secEl.textContent = Math.max(0, Math.ceil(leftMs / 1000));
        if (leftMs <= 0) {
          clearInterval(qteInterval);
          state.history.push(JSON.parse(JSON.stringify(state)));
          loadScene(scene.timeoutNext);
        }
      }, 100);
    }
  }

  document.getElementById("btn-cg-continue").onclick = () => {
    playSFX("sfx_click", 0.45, 600);
    document.getElementById("cg-layer").classList.add("hidden");
    renderCurrentLine();
  };

  document.getElementById("btn-close-item").onclick = () => {
    playSFX("sfx_click", 0.45, 600);
    document.getElementById("item-modal").classList.add("hidden");
  };

  document.getElementById("dialogue-box").onclick = () => {
    const scene = DATA.scenes[state.currentSceneId];
    if (!scene || !scene.lines) return;
    if (state.lineIndex < scene.lines.length - 1) {
      playSFX("sfx_click", 0.35, 500);
      state.lineIndex++;
      renderCurrentLine();
    }
  };

  document.getElementById("btn-audio-toggle").onclick = (e) => {
    state.audioEnabled = !state.audioEnabled;
    e.currentTarget.style.opacity = state.audioEnabled ? "1" : "0.4";
    if (!state.audioEnabled) {
      stopAllAudioFast();
      fadeOutAndStop(currentAudio);
      currentAudio = null;
      currentTrack = "";
    } else {
      const sc = DATA.scenes[state.currentSceneId];
      playMusic(sc ? sc.music : "ambient_winter");
    }
  };

  document.getElementById("btn-log").onclick = () => {
    playSFX("sfx_click", 0.4, 600);
    const list = document.getElementById("log-list");
    list.innerHTML = state.log.map(item => `<li>${item}</li>`).join("");
    document.getElementById("modal-log").classList.remove("hidden");
  };

  document.getElementById("btn-rewind").onclick = () => {
    if (state.history.length === 0) return;
    playSFX("sfx_click", 0.4, 600);
    if (state.energy < 5) {
      showToast("НЕДОСТАТОЧНО ЭНЕРГИИ", "Откат недоступен", "Для отмены выбора необходимо накопить минимум 5 единиц энергии.");
      return;
    }
    const qObj = DATA.rewindQuestions[Math.floor(Math.random() * DATA.rewindQuestions.length)];
    document.getElementById("rewind-question").textContent = qObj.q;
    const optsBox = document.getElementById("rewind-options");
    optsBox.innerHTML = "";

    const shuffled = qObj.options.map((text, idx) => ({ text, isCorrect: idx === qObj.correct }))
      .sort(() => Math.random() - 0.5);

    shuffled.forEach(opt => {
      const b = document.createElement("button");
      b.className = "rewind-opt-btn";
      b.textContent = opt.text;
      b.onclick = () => {
        document.getElementById("modal-rewind").classList.add("hidden");
        if (opt.isCorrect) {
          const prev = state.history.pop();
          state = prev;
          showToast("ДОСТУП ПОДТВЕРЖДЁН", "Выбор отменён", "Дневник событий успешно возвращён на один шаг назад.");
          loadScene(state.currentSceneId);
        } else {
          state.energy = Math.max(0, state.energy - 5);
          updateHUD(DATA.scenes[state.currentSceneId]?.chapter);
          showToast("ОШИБКА АРХИВА", "Неверный ответ", "Откат заблокирован системой защиты Сектора К-18. Списано 5 единиц энергии.");
        }
      };
      optsBox.appendChild(b);
    });
    document.getElementById("modal-rewind").classList.remove("hidden");
  };

  document.getElementById("btn-toast-ok").onclick = () => {
    playSFX("sfx_click", 0.4, 600);
    document.getElementById("modal-toast").classList.add("hidden");
  };

  document.querySelectorAll(".close-modal").forEach(btn => {
    btn.onclick = () => {
      playSFX("sfx_click", 0.4, 600);
      btn.closest(".modal-backdrop").classList.add("hidden");
    };
  });
});
