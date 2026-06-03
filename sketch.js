let handpose;
let video;
let hands = []; 
let enemies = [];
let score = 0;
let playerHP = 100;
let modelLoaded = false; 

// 遊戲狀態機：START (選單), STAGE_SELECT (選關), HELP, PLAY, GAMEOVER, WIN
let gameState = "START"; 
let gameMode = "STAGE"; 
let currentStage = 1;   

let crosshair = { x: 0, y: 0 };
let gunPos = { x: 0, y: 0 }; 
let canShoot = true;
let currentLang = 'TW'; 

// 效能優化：減少流星數量，減輕背景繪圖負擔
let spaceStars = [];
const STAR_COUNT = 25; 

// 排行榜與歷史高分系統 (由 localStorage 實現持久化)
let hiScore = 0;
let leaderBoard = [];

// 特效計時器
let screenShakeTimer = 0;    
let muzzleFlashTimer = 0;    
let laserBeam = null;        
let hitMarkers = [];         

const UI_TEXT = {
  TW: {
    title: "薩克突擊 AR：進化戰線",
    loading: "E.F.S.F. 戰術系統初始化中...",
    stageMode: "關卡模式",
    endlessMode: "無盡挑戰",
    helpBtn: "戰術說明",
    backBtn: "返回選單",
    helpTitle: "【 地球聯邦軍 - 戰術指南 】",
    help1: "1. 移動「食指尖」控制光束槍瞄準，下壓「大拇指」即可發動擊發！",
    help2: "2. FZ型薩克會啟動推進器撲來，並在眼前揮舞高熱能斧進行致命猛劈。",
    help3: "3. 設有 1~30 獨立戰域；挑戰無盡模式可登入聯邦軍本機英雄榜。",
    failed: "【 機體大破 · MISSION FAILED 】",
    win: "【 戰域肅清 · MISSION COMPLETE 】",
    hp: "RX-78 裝甲值",
    defeated: "擊墜數",
    stage: "STAGE",
    selectTitle: "--- 請選擇作戰戰域 (1 - 30) ---",
    rankTitle: "【 聯邦軍無盡榜 TOP 5 】"
  },
  EN: {
    title: "ZAKU SHOOTER AR: EVOLUTION",
    loading: "E.F.S.F. System Initializing...",
    stageMode: "STAGE MODE",
    endlessMode: "ENDLESS MODE",
    helpBtn: "BRIEFING",
    backBtn: "BACK TO MENU",
    helpTitle: "--- E.F.S.F. TACTICAL BRIEFING ---",
    help1: "1. Move 'Index Finger' to aim and pinch 'Thumb' to fire Beam Rifle.",
    help2: "2. Zakus ignite thrusters to charge and wield Heat Hawks to slash your cockpit.",
    help3: "3. 30 tactical stages available. Endless mode saves data to local registry.",
    failed: "MISSION FAILED",
    win: "STAGE CLEARED - WIN",
    hp: "ARMOR HP",
    defeated: "KILLS",
    stage: "STAGE",
    selectTitle: "--- SELECT TACTICAL ZONE (1 - 30) ---",
    rankTitle: "--- ENDLESS TOP 5 RECORDS ---"
  }
};

function setup() {
  createCanvas(windowWidth, windowHeight);
  
  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();

  // 讀取瀏覽器內保存的歷史高分與排行榜
  hiScore = parseInt(localStorage.getItem("zaku_hiScore")) || 0;
  leaderBoard = JSON.parse(localStorage.getItem("zaku_leaderBoard")) || [0, 0, 0, 0, 0];

  let options = { flipped: true, maxHands: 1, runtime: "mediapipe", modelType: "lite" }; // 改用 lite 模型大幅提升效能
  handpose = ml5.handPose(video, options, modelReady);

  crosshair.x = width / 2;
  crosshair.y = height / 2;
  gunPos.x = width * 0.75;
  gunPos.y = height;

  for (let i = 0; i < STAR_COUNT; i++) {
    spaceStars.push({ x: random(-width/2, width/2), y: random(-height/2, height/2), z: random(width) });
  }

  rectMode(CENTER);
  ellipseMode(CENTER);
  textAlign(CENTER, CENTER);
}

function modelReady() {
  modelLoaded = true; 
  handpose.detectStart(video, results => { hands = results; });
}

function windowResized() { resizeCanvas(windowWidth, windowHeight); }

function resetGame() {
  score = 0;
  playerHP = 100;
  enemies = [];
  hitMarkers = [];
  crosshair.x = width / 2;
  crosshair.y = height / 2;
}

// 儲存分數到本地紀錄
function saveEndlessScore(finalScore) {
  if (finalScore > hiScore) {
    hiScore = finalScore;
    localStorage.setItem("zaku_hiScore", hiScore);
  }
  // 更新前五名排行榜
  leaderBoard.push(finalScore);
  leaderBoard.sort((a, b) => b - a); // 降序排列
  leaderBoard = leaderBoard.slice(0, 5); // 只取前五名
  localStorage.setItem("zaku_leaderBoard", JSON.stringify(leaderBoard));
}

function draw() {
  push();
  if (screenShakeTimer > 0) {
    translate(random(-6, 6), random(-6, 6)); // 降低震動幅度優化畫面流暢度
    screenShakeTimer--;
  }

  background(6, 9, 16); 
  drawWarpingStars(); 

  switch (gameState) {
    case "START": drawStartScreen(); break;
    case "STAGE_SELECT": drawStageSelectScreen(); break;
    case "HELP": drawHelpScreen(); break;
    case "PLAY": runGame(); break;
    case "GAMEOVER": drawEndScreen(UI_TEXT[currentLang].failed, color(255, 50, 50)); break;
    case "WIN": drawEndScreen(UI_TEXT[currentLang].win, color(50, 255, 100)); break;
  }
  pop();
  drawMiniCamera();
}

function runGame() {
  handleHandTracking();
  updateEnemies();
  drawLaserAndFlashes(); 
  drawHitMarkers();      
  drawFederationCockpitUI(); 
  drawBeamRifle();           
  drawCrosshair();
  
  if (playerHP <= 0) {
    if (gameMode === "ENDLESS") saveEndlessScore(score);
    gameState = "GAMEOVER";
  }
  
  if (gameMode === "STAGE") {
    // 每一關的過關目標：第 1 關打 5 隻，之後每關遞增 2 隻 (第 30 關目標為 63 隻)
    let targetKills = 5 + (currentStage * 2);
    if (score >= targetKills) {
      gameState = "WIN"; 
    }
  }
}

function handleHandTracking() {
  if (hands && hands.length > 0) {
    let hand = hands[0];
    if (hand.index_finger_tip && hand.thumb_tip) {
      crosshair.x = lerp(crosshair.x, map(hand.index_finger_tip.x, 0, 640, 0, width), 0.3);
      crosshair.y = lerp(crosshair.y, map(hand.index_finger_tip.y, 0, 480, 0, height), 0.3);
      let d = dist(hand.thumb_tip.x, hand.thumb_tip.y, hand.index_finger_tip.x, hand.index_finger_tip.y);
      if (d < 45 && canShoot) { shoot(); canShoot = false; } 
      else if (d > 55) { canShoot = true; }
    }
  }
}

function shoot() {
  screenShakeTimer = 4; muzzleFlashTimer = 4;    
  laserBeam = { startX: gunPos.x - 30, startY: gunPos.y - 140, endX: crosshair.x, endY: crosshair.y };
  for (let i = enemies.length - 1; i >= 0; i--) {
    let e = enemies[i];
    if (dist(crosshair.x, crosshair.y, e.x, e.y) < e.size * 0.7) { 
      screenShakeTimer = 8;
      hitMarkers.push({ x: e.x, y: e.y, timer: 20, text: "HIT" });
      enemies.splice(i, 1); score++; return; 
    }
  }
  hitMarkers.push({ x: crosshair.x, y: crosshair.y - 20, timer: 12, text: "MISS" });
}

function drawLaserAndFlashes() {
  if (muzzleFlashTimer > 0) {
    push();
    fill(255, 255, 240, muzzleFlashTimer * 15); rect(width/2, height/2, width, height);
    if (laserBeam) {
      stroke(255, 100, 150, muzzleFlashTimer * 50); strokeWeight(6);
      line(laserBeam.startX, laserBeam.startY, laserBeam.endX, laserBeam.endY);
    }
    muzzleFlashTimer--; pop();
  }
}

function drawHitMarkers() {
  for (let i = hitMarkers.length - 1; i >= 0; i--) {
    let hm = hitMarkers[i]; push(); hm.y -= 1.5;
    let alpha = map(hm.timer, 0, 20, 0, 255);
    fill(255, 50, 50, alpha); textSize(20); text(hm.text, hm.x, hm.y);
    pop(); hm.timer--; if (hm.timer <= 0) hitMarkers.splice(i, 1);
  }
}

function updateEnemies() {
  let spawnRate = 90;
  let growthSpeed = 1.5;
  
  if (gameMode === "STAGE") {
    // 根據選定的關卡難度線性增加
    spawnRate = max(35, 100 - (currentStage * 2)); 
    growthSpeed = 1.3 + (currentStage * 0.1);
  } else {
    // 無盡模式隨分數增強
    spawnRate = max(30, 90 - floor(score * 1.2));
    growthSpeed = 1.5 + (score * 0.05);
  }

  if (frameCount % spawnRate === 0) {
    let spot = floor(random(0, 5)); 
    let fx, fy;
    if (spot === 0) { fx = width * 0.22; fy = height * 0.26; }       
    else if (spot === 1) { fx = width * 0.78; fy = height * 0.26; }  
    else if (spot === 2) { fx = width * 0.5;  fy = height * 0.45; }  
    else if (spot === 3) { fx = width * 0.22; fy = height * 0.62; } 
    else { fx = width * 0.78; fy = height * 0.62; }                     

    enemies.push({ x: fx, y: fy, size: 10, gSpeed: random(growthSpeed, growthSpeed + 0.5), status: "APPROACH", pTimer: 75 });
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    let e = enemies[i];
    if (e.status === "APPROACH") {
      e.size += e.gSpeed;
      if (e.size > 200) e.status = "ATTACK_READY";
      drawDetailedZaku(e.x, e.y, e.size, false, "APPROACH", 0);
    } else {
      e.pTimer--;
      if (e.pTimer <= 0) { playerHP -= 20; screenShakeTimer = 15; enemies.splice(i, 1); continue; }
      drawDetailedZaku(e.x, e.y, e.size, e.pTimer % 10 < 5, "ATTACK_READY", e.pTimer);
    }
  }
}

// 效能優化版薩克繪製：精簡不必要的細節，確保30關卡模式下完全不卡頓
function drawDetailedZaku(x, y, size, isFlashing, status, axeTimer) {
  push(); translate(x, y); stroke(20, 35, 20); strokeWeight(size * 0.018);
  let col = isFlashing ? color(230, 40, 40) : color(100, 125, 95);     
  let dGreen = isFlashing ? color(180, 20, 20) : color(60, 80, 60);       

  if (status === "APPROACH") {
    fill(255, 120, 0, 180); rect(-size*0.22, size*0.75, size*0.1, size*0.2); rect(size*0.22, size*0.75, size*0.1, size*0.2); // 簡化推進火光
  }
  fill(col);
  rect(-size * 0.22, size * 0.6, size * 0.14, size * 0.4, size * 0.03); rect(size * 0.22, size * 0.6, size * 0.14, size * 0.4, size * 0.03); // 雙腿
  fill(dGreen); rect(0, size * 0.35, size * 0.4, size * 0.15); // 裙甲掛載
  rect(0, 0, size * 0.46, size * 0.22, size * 0.04); // 胸甲
  fill(230, 40, 40); rect(0, 0, size * 0.12, size * 0.12); // 紅色艙門
  
  fill(dGreen); rect(-size * 0.34, -size * 0.05, size * 0.12, size * 0.3); // 右肩盾
  fill(col); ellipse(size * 0.34, -size * 0.05, size * 0.16, size * 0.16); // 左肩甲
  triangle(size * 0.34, -size * 0.13, size * 0.3, -size * 0.2, size * 0.38, -size * 0.2); // 簡化撞釘
  rect(-size * 0.33, size * 0.2, size * 0.08, size * 0.2); // 左臂

  fill(col); rect(0, -size * 0.22, size * 0.24, size * 0.14, size * 0.06); // 頭盔
  fill(255, 0, 90); ellipse(0, -size * 0.22, size * 0.04, size * 0.04); // 單眼

  if (status === "ATTACK_READY") {
    let progress = map(axeTimer, 75, 0, 0, 1.5);
    push(); translate(size * 0.33, size * 0.1); rotate(-0.5 + progress);
    fill(col); rect(0, 0, size * 0.08, size * 0.2); // 右臂舉起
    fill(255, 200, 0); rect(size * 0.06, -size * 0.1, size * 0.08, size * 0.12); // 簡化熱能斧
    pop();
  }
  pop();
}

function drawFederationCockpitUI() {
  let t = UI_TEXT[currentLang];
  stroke(0, 255, 150, 100); strokeWeight(2); noFill(); rect(width / 2, height / 2, width - 40, height - 40, 10);
  fill(20, 25, 35, 220); rect(240, height - 55, 340, 60, 4); 
  noStroke(); fill(40, 60, 50); rect(250, height - 45, 250, 16);
  fill(playerHP > 30 ? color(0, 255, 150) : color(255, 40, 40));
  rect(125 + map(playerHP, 0, 100, 0, 250)/2, height - 45, map(playerHP, 0, 100, 0, 250), 16);
  
  fill(255); textSize(12); text(playerHP + "%", 250, height - 45);
  textSize(13); 
  if (gameMode === "STAGE") {
    text(`${t.stage} ${currentStage} / 30 [GOAL: ${5 + (currentStage * 2)}]`, 140, height - 72);
  } else {
    text(`ENDLESS [HI-SCORE: ${hiScore}]`, 140, height - 72);
  }
  fill(255, 180, 0); textSize(20); text(`${t.defeated}: ${score}`, width - 180, height - 55);
}

function drawBeamRifle() {
  gunPos.x = lerp(gunPos.x, map(mouseX, 0, width, width * 0.73, width * 0.77), 0.1);
  gunPos.y = lerp(gunPos.y, map(mouseY, 0, height, height * 0.96, height * 1.04), 0.1);
  push(); translate(gunPos.x, gunPos.y); rectMode(CENTER); noStroke();
  fill(35, 40, 50); rect(-30, -60, 45, 120, 4); rect(-30, -110, 20, 50); fill(255, 200, 0); ellipse(-30, -65, 18, 18);
  if (muzzleFlashTimer > 0) { fill(255, 100, 150, muzzleFlashTimer * 45); ellipse(-30, -130, 60, 60); }
  pop();
}

function drawCrosshair() {
  push(); translate(crosshair.x, crosshair.y); stroke(0, 255, 150); strokeWeight(2); noFill();
  ellipse(0, 0, 48, 48); ellipse(0, 0, 4, 4); line(-30, 0, -12, 0); line(12, 0, 30, 0); line(0, -30, 0, -12); line(0, 12, 0, 30);
  pop();
}

function drawMiniCamera() {
  let camW = 140; let camH = 105; let camX = width - camW - 40; let camY = 50;
  push(); stroke(0, 255, 150, 120); strokeWeight(2); noFill(); rect(camX + camW/2, camY + camH/2, camW, camH);
  push(); translate(camX + camW, camY); scale(-1, 1); image(video, 0, 0, camW, camH); pop();
  if (hands && hands.length > 0 && hands[0].index_finger_tip) {
    fill(0, 255, 0); noStroke(); ellipse(camX + map(hands[0].index_finger_tip.x, 0, 640, 0, camW), camY + map(hands[0].index_finger_tip.y, 0, 480, 0, camH), 10, 10);
  }
  pop();
}

function drawWarpingStars() {
  push(); translate(width / 2, height / 2); stroke(255, 100);
  for (let i = 0; i < spaceStars.length; i++) {
    let s = spaceStars[i]; s.z -= 8;
    if (s.z <= 0) { s.x = random(-width/2, width/2); s.y = random(-height/2, height/2); s.z = width; }
    let sx = map(s.x / s.z, 0, 1, 0, width); let sy = map(s.y / s.z, 0, 1, 0, height);
    strokeWeight(map(s.z, 0, width, 3, 0.5));
    line(sx, sy, map(s.x / (s.z + 15), 0, 1, 0, width), map(s.y / (s.z + 15), 0, 1, 0, height));
  }
  pop();
}

function drawStartScreen() {
  let t = UI_TEXT[currentLang]; fill(255); textSize(width * 0.03); text(t.title, width / 2, height / 2 - 140);
  if (!modelLoaded) { fill(255, 150, 0); textSize(18); text(t.loading, width / 2, height / 2 + 40); return; }

  drawButton(width / 2, height / 2 - 40, 240, 45, t.stageMode, () => { gameState = "STAGE_SELECT"; });
  drawButton(width / 2, height / 2 + 20, 240, 45, t.endlessMode, () => { resetGame(); gameMode = "ENDLESS"; gameState = "PLAY"; });
  drawButton(width / 2, height / 2 + 80, 240, 45, t.helpBtn, () => { gameState = "HELP"; });

  // 渲染無盡排行板
  fill(0, 255, 150, 180); textSize(15); text(t.rankTitle, width/2, height/2 + 150);
  fill(200); textSize(13);
  for(let i=0; i<5; i++) { text(`RANK ${i+1}: ${leaderBoard[i] || 0}`, width/2, height/2 + 175 + i*20); }

  drawLangButton(width / 2 - 60, height - 60, "繁中", 'TW'); drawLangButton(width / 2 + 60, height - 60, "EN", 'EN');
}

// 建立 1~30 關卡選擇面格
function drawStageSelectScreen() {
  let t = UI_TEXT[currentLang]; fill(0, 255, 150); textSize(24); text(t.selectTitle, width / 2, 60);
  
  let cols = 6; let rows = 5;
  let btnW = 75; let btnH = 45;
  let startX = width / 2 - ((cols - 1) * 95) / 2;
  let startY = 140;

  for (let i = 0; i < 30; i++) {
    let c = i % cols; let r = floor(i / cols);
    let bx = startX + c * 95; let by = startY + r * 65;
    drawButton(bx, by, btnW, btnH, `${i + 1}`, () => {
      currentStage = i + 1; resetGame(); gameMode = "STAGE"; gameState = "PLAY";
    });
  }
  drawButton(width / 2, height - 70, 200, 45, t.backBtn, () => { gameState = "START"; });
}

function drawHelpScreen() {
  let t = UI_TEXT[currentLang]; fill(0, 255, 150); textSize(26); text(t.helpTitle, width / 2, height / 2 - 120);
  fill(230); textSize(16); text(t.help1, width / 2, height / 2 - 40); text(t.help2, width / 2, height / 2 + 10); text(t.help3, width / 2, height / 2 + 60);
  drawButton(width / 2, height / 2 + 140, 220, 45, t.backBtn, () => { gameState = "START"; });
}

function drawEndScreen(titleMsg, titleColor) {
  let t = UI_TEXT[currentLang]; fill(5, 8, 15, 245); rect(width/2, height/2, width, height);
  fill(titleColor); textSize(45); text(titleMsg, width / 2, height / 2 - 60);
  fill(255, 200, 0); textSize(22); text(`SCORE: ${score}`, width/2, height/2);
  drawButton(width / 2, height / 2 + 70, 240, 45, t.backBtn, () => { gameState = "START"; });
}

function drawButton(x, y, w, h, label, callback) {
  let isHover = mouseX > x - w/2 && mouseX < x + w/2 && mouseY > y - h/2 && mouseY < y + h/2; push();
  if (isHover) { fill(0, 255, 150, 50); stroke(0, 255, 150); strokeWeight(2); if (mouseIsPressed) { callback(); mouseIsPressed = false; } } 
  else { fill(16, 22, 30, 200); stroke(0, 255, 150, 120); strokeWeight(1); }
  rect(x, y, w, h, 4); fill(255); textSize(14); text(label, x, y); pop();
}

function drawLangButton(x, y, label, langCode) {
  let w = 65; let h = 30;
  let isHover = mouseX > x - w/2 && mouseX < x + w/2 && mouseY > y - h/2 && mouseY < y + h/2; push();
  if (currentLang === langCode) { fill(0, 255, 150, 90); stroke(0, 255, 150); strokeWeight(2); } 
  else if (isHover) { fill(0, 255, 150, 40); stroke(0, 255, 150); if (mouseIsPressed) { currentLang = langCode; mouseIsPressed = false; } } 
  else { fill(12, 18, 24, 180); stroke(255, 255, 255, 50); }
  rect(x, y, w, h, 4); fill(255); textSize(12); text(label, x, y); pop();
}