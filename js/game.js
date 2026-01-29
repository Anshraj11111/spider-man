/**
 * Game Class - FUN VERSION with screen shake, combos, and juice
 */
class Game {
    constructor(options = {}) {
        this.canvas = options.canvas;
        this.ctx = this.canvas.getContext('2d');

        this.roundTime = 60;
        this.roundsToWin = 2;
        this.groundY = 400;

        this.player1 = null;
        this.player2 = null;
        this.localPlayer = null;
        this.remotePlayer = null;

        this.state = 'waiting';
        this.roundNumber = 1;
        this.timer = this.roundTime;
        this.p1Wins = 0;
        this.p2Wins = 0;
        this.countdown = 3;

        this.onHealthUpdate = options.onHealthUpdate || (() => { });
        this.onTimerUpdate = options.onTimerUpdate || (() => { });
        this.onRoundEnd = options.onRoundEnd || (() => { });
        this.onGameEnd = options.onGameEnd || (() => { });
        this.onActionIndicator = options.onActionIndicator || (() => { });
        this.onSound = options.onSound || (() => { });

        this.networking = null;
        this.isHost = false;

        this.lastTime = 0;
        this.animationId = null;
        this.timerInterval = null;

        // Screen shake
        this.screenShake = { x: 0, y: 0, intensity: 0 };

        // Slowmo on big hits
        this.slowmo = 1;

        // Background elements
        this.stars = [];
        this.particles = [];
        this.cityBuildings = [];
        this.gridLines = [];
        this.time = 0;

        // Arena
        this.initArena();
    }

    initArena() {
        const w = this.canvas.width;
        const h = this.canvas.height;

        // Create stars
        for (let i = 0; i < 80; i++) {
            this.stars.push({
                x: Math.random() * w,
                y: Math.random() * (this.groundY - 50),
                size: Math.random() * 2 + 0.5,
                twinkle: Math.random() * Math.PI * 2,
                speed: Math.random() * 0.02 + 0.01
            });
        }

        // Create city skyline
        const buildingCount = 15;
        for (let i = 0; i < buildingCount; i++) {
            const bw = Math.random() * 60 + 40;
            this.cityBuildings.push({
                x: (w / buildingCount) * i - 20,
                width: bw,
                height: Math.random() * 120 + 60,
                windows: Math.floor(Math.random() * 8) + 3,
                color: `hsl(${220 + Math.random() * 20}, 30%, ${8 + Math.random() * 5}%)`
            });
        }

        // Create grid lines for floor
        for (let i = 0; i < 20; i++) {
            this.gridLines.push({
                z: i * 30,
                opacity: 1 - (i / 20)
            });
        }
    }

    init(networking, isHost) {
        this.networking = networking;
        this.isHost = isHost;

        // Create players closer together for more action
        const p1X = 350;
        const p2X = 650;

        this.player1 = new StickFigure({
            x: p1X,
            y: this.groundY,
            facing: 1,
            isPlayer1: true,
            groundY: this.groundY,
            minX: 80,
            maxX: this.canvas.width - 80
        });

        this.player2 = new StickFigure({
            x: p2X,
            y: this.groundY,
            facing: -1,
            isPlayer1: false,
            groundY: this.groundY,
            minX: 80,
            maxX: this.canvas.width - 80
        });

        if (isHost) {
            this.localPlayer = this.player1;
            this.remotePlayer = this.player2;
        } else {
            this.localPlayer = this.player2;
            this.remotePlayer = this.player1;
        }

        this.state = 'waiting';
    }

    start() {
        this.state = 'countdown';
        this.countdown = 3;
        this.startCountdown();
    }

    startCountdown() {
        this.onActionIndicator('GET READY!');

        const interval = setInterval(() => {
            if (this.countdown > 0) {
                this.onActionIndicator(this.countdown.toString());
                this.onSound('countdown');
                this.countdown--;
            } else {
                clearInterval(interval);
                this.onActionIndicator('FIGHT!');
                this.onSound('fight');
                setTimeout(() => {
                    this.state = 'fighting';
                    this.startGameLoop();
                    this.startTimer();
                }, 500);
            }
        }, 700);
    }

    startGameLoop() {
        const loop = (timestamp) => {
            const rawDt = Math.min(timestamp - this.lastTime, 50);
            this.lastTime = timestamp;

            // Apply slowmo
            const dt = rawDt * this.slowmo;

            // Decay slowmo
            if (this.slowmo < 1) {
                this.slowmo = Math.min(1, this.slowmo + 0.02);
            }

            this.update(dt);
            this.render();

            if (this.state !== 'gameOver') {
                this.animationId = requestAnimationFrame(loop);
            }
        };
        this.animationId = requestAnimationFrame(loop);
    }

    stopGameLoop() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
    }

    startTimer() {
        this.timer = this.roundTime;
        this.onTimerUpdate(this.timer);

        this.timerInterval = setInterval(() => {
            if (this.state === 'fighting') {
                this.timer--;
                this.onTimerUpdate(this.timer);
                if (this.timer <= 0) this.endRound();
            }
        }, 1000);
    }

    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }

    update(dt) {
        if (this.state !== 'fighting') return;

        // Update players
        this.player1.update(dt);
        this.player2.update(dt);

        // Face each other
        this.player1.facing = this.player1.x < this.player2.x ? 1 : -1;
        this.player2.facing = this.player2.x < this.player1.x ? 1 : -1;

        // Prevent overlap (push apart)
        this.preventOverlap();

        // Check collisions
        this.checkCollisions();

        // Update screen shake
        this.screenShake.intensity *= 0.9;
        this.screenShake.x = (Math.random() - 0.5) * this.screenShake.intensity;
        this.screenShake.y = (Math.random() - 0.5) * this.screenShake.intensity;

        // Update health UI
        this.onHealthUpdate(this.player1.health, this.player2.health);

        // Round end check
        if (this.player1.health <= 0 || this.player2.health <= 0) {
            this.endRound();
        }

        // Sync with opponent
        this.sendState();
    }

    preventOverlap() {
        const minDist = 60;
        const dist = Math.abs(this.player1.x - this.player2.x);

        if (dist < minDist) {
            const push = (minDist - dist) / 2;
            if (this.player1.x < this.player2.x) {
                this.player1.x -= push;
                this.player2.x += push;
            } else {
                this.player1.x += push;
                this.player2.x -= push;
            }
        }
    }

    checkCollisions() {
        // Player 1 vs Player 2
        if (this.player1.hitbox && !this.player1.hasHitThisAttack) {
            if (this.boxesOverlap(this.player1.hitbox, this.player2.hurtbox)) {
                const dmg = this.player2.takeDamage(
                    this.player1.hitbox.damage,
                    this.player1.hitbox.knockback,
                    this.player1
                );

                if (dmg > 0) {
                    this.player1.stats.hitsLanded++;
                    this.player1.stats.damageDealt += dmg;
                    this.player1.registerHit();

                    // JUICY feedback
                    this.addScreenShake(dmg > 5 ? 15 : 8);
                    if (dmg > 8) this.slowmo = 0.3; // Big hit slowmo

                    // Sound
                    if (this.player2.isBlocking) {
                        this.onSound('block');
                    } else {
                        this.onSound('hit');
                    }

                    // Sync
                    if (this.networking && this.isHost) {
                        this.networking.sendDamage({
                            attacker: 'P1', target: 'P2',
                            damage: dmg, blocked: this.player2.isBlocking
                        });
                    }
                }
            }
        }

        // Player 2 vs Player 1
        if (this.player2.hitbox && !this.player2.hasHitThisAttack) {
            if (this.boxesOverlap(this.player2.hitbox, this.player1.hurtbox)) {
                const dmg = this.player1.takeDamage(
                    this.player2.hitbox.damage,
                    this.player2.hitbox.knockback,
                    this.player2
                );

                if (dmg > 0) {
                    this.player2.stats.hitsLanded++;
                    this.player2.stats.damageDealt += dmg;
                    this.player2.registerHit();

                    this.addScreenShake(dmg > 5 ? 15 : 8);
                    if (dmg > 8) this.slowmo = 0.3;

                    if (this.player1.isBlocking) {
                        this.onSound('block');
                    } else {
                        this.onSound('hit');
                    }

                    if (this.networking && !this.isHost) {
                        this.networking.sendDamage({
                            attacker: 'P2', target: 'P1',
                            damage: dmg, blocked: this.player1.isBlocking
                        });
                    }
                }
            }
        }
    }

    addScreenShake(intensity) {
        this.screenShake.intensity = Math.max(this.screenShake.intensity, intensity);
    }

    boxesOverlap(a, b) {
        return a.x < b.x + b.width &&
            a.x + a.width > b.x &&
            a.y < b.y + b.height &&
            a.y + a.height > b.y;
    }

    sendState() {
        if (!this.networking || !this.networking.isConnected) return;

        this.networking.sendGameState({
            x: this.localPlayer.x,
            y: this.localPlayer.y,
            health: this.localPlayer.health,
            blocking: this.localPlayer.isBlocking,
            ducking: this.localPlayer.isDucking,
            attack: this.localPlayer.attackType,
            punchExtend: this.localPlayer.punchExtend,
            kickExtend: this.localPlayer.kickExtend
        });
    }

    handleGameData(data) {
        if (!data) return;

        switch (data.type) {
            case 'pose':
                if (data.action && this.remotePlayer) {
                    this.remotePlayer.setPoseFromLandmarks({ action: data.action });
                }
                break;

            case 'gameState':
                if (this.remotePlayer) {
                    this.remotePlayer.x += (data.x - this.remotePlayer.x) * 0.4;
                    this.remotePlayer.y += (data.y - this.remotePlayer.y) * 0.4;
                    this.remotePlayer.isBlocking = data.blocking;
                    this.remotePlayer.isDucking = data.ducking;

                    if (data.attack && !this.remotePlayer.attackType) {
                        this.remotePlayer.attack(data.attack);
                    }

                    // Sync animation
                    if (data.punchExtend !== undefined) {
                        this.remotePlayer.punchExtend = data.punchExtend;
                    }
                    if (data.kickExtend !== undefined) {
                        this.remotePlayer.kickExtend = data.kickExtend;
                    }
                }
                break;

            case 'damage':
                if (data.target === 'P1' && data.attacker === 'P2') {
                    this.player1.health = Math.max(0, this.player1.health - data.damage);
                    if (!data.blocked) {
                        this.player1.isHit = true;
                        this.player1.hitStunTimer = 350;
                        this.player1.addEffect('HIT!', '#ff0');
                    }
                    this.addScreenShake(10);
                    this.onSound(data.blocked ? 'block' : 'hit');
                } else if (data.target === 'P2' && data.attacker === 'P1') {
                    this.player2.health = Math.max(0, this.player2.health - data.damage);
                    if (!data.blocked) {
                        this.player2.isHit = true;
                        this.player2.hitStunTimer = 350;
                        this.player2.addEffect('HIT!', '#ff0');
                    }
                    this.addScreenShake(10);
                    this.onSound(data.blocked ? 'block' : 'hit');
                }
                break;

            case 'gameOver':
                this.handleGameOverData(data);
                break;

            case 'rematch':
                if (data.request) this.resetForRematch();
                break;
        }
    }

    handleLocalPose(poseData) {
        if (!this.localPlayer || this.state !== 'fighting') return;

        this.localPlayer.setPoseFromLandmarks(poseData);

        if (this.networking && this.networking.isConnected && poseData.action !== 'idle') {
            this.networking.sendPose(poseData);
        }
    }

    endRound() {
        if (this.state === 'roundOver') return;
        this.state = 'roundOver';
        this.stopTimer();

        let winner = null;
        if (this.player1.health <= 0) {
            winner = 'P2';
            this.p2Wins++;
            this.onActionIndicator('K.O.!');
        } else if (this.player2.health <= 0) {
            winner = 'P1';
            this.p1Wins++;
            this.onActionIndicator('K.O.!');
        } else {
            if (this.player1.health > this.player2.health) {
                winner = 'P1';
                this.p1Wins++;
            } else if (this.player2.health > this.player1.health) {
                winner = 'P2';
                this.p2Wins++;
            }
            this.onActionIndicator('TIME!');
        }

        // Big shake on KO
        this.addScreenShake(25);
        this.slowmo = 0.2;

        this.onSound('roundEnd');
        this.onRoundEnd(winner, this.p1Wins, this.p2Wins);

        if (this.p1Wins >= this.roundsToWin || this.p2Wins >= this.roundsToWin) {
            setTimeout(() => this.endGame(), 2000);
        } else {
            setTimeout(() => this.startNextRound(), 2500);
        }
    }

    startNextRound() {
        this.roundNumber++;
        this.player1.reset(350, 1);
        this.player2.reset(650, -1);
        this.onHealthUpdate(100, 100);
        this.slowmo = 1;
        this.start();
    }

    endGame() {
        this.state = 'gameOver';
        this.stopGameLoop();
        this.stopTimer();

        const winner = this.p1Wins > this.p2Wins ? 'P1' : 'P2';
        const isLocalWinner = (winner === 'P1' && this.isHost) || (winner === 'P2' && !this.isHost);

        this.onGameEnd({
            winner,
            isLocalWinner,
            p1Wins: this.p1Wins,
            p2Wins: this.p2Wins,
            stats: this.localPlayer.stats
        });

        if (this.networking && this.isHost) {
            this.networking.sendGameOver({ winner, p1Wins: this.p1Wins, p2Wins: this.p2Wins });
        }
    }

    handleGameOverData(data) {
        if (this.state === 'gameOver') return;
        this.state = 'gameOver';
        this.stopGameLoop();
        this.stopTimer();

        const isLocalWinner = (data.winner === 'P1' && this.isHost) || (data.winner === 'P2' && !this.isHost);

        this.onGameEnd({
            winner: data.winner,
            isLocalWinner,
            p1Wins: data.p1Wins,
            p2Wins: data.p2Wins,
            stats: this.localPlayer.stats
        });
    }

    requestRematch() {
        if (this.networking) this.networking.sendRematchRequest();
        this.resetForRematch();
    }

    resetForRematch() {
        this.roundNumber = 1;
        this.p1Wins = 0;
        this.p2Wins = 0;
        this.slowmo = 1;

        this.player1.reset(350, 1);
        this.player1.stats = { hitsLanded: 0, damageDealt: 0, blocksSuccessful: 0, maxCombo: 0 };

        this.player2.reset(650, -1);
        this.player2.stats = { hitsLanded: 0, damageDealt: 0, blocksSuccessful: 0, maxCombo: 0 };

        this.onHealthUpdate(100, 100);
        this.start();
    }

    render() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        this.time += 0.016;

        ctx.save();

        // Apply screen shake
        ctx.translate(this.screenShake.x, this.screenShake.y);

        // === SKY GRADIENT ===
        const skyGrad = ctx.createLinearGradient(0, 0, 0, this.groundY);
        skyGrad.addColorStop(0, '#050510');
        skyGrad.addColorStop(0.3, '#0a0a20');
        skyGrad.addColorStop(0.7, '#101030');
        skyGrad.addColorStop(1, '#151540');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, w, this.groundY);

        // === STARS ===
        for (const star of this.stars) {
            star.twinkle += star.speed;
            const alpha = 0.3 + Math.sin(star.twinkle) * 0.4;
            ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.beginPath();
            ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
            ctx.fill();
        }

        // === CITY SKYLINE ===
        for (const b of this.cityBuildings) {
            const baseY = this.groundY - 20;

            // Building silhouette
            ctx.fillStyle = b.color;
            ctx.fillRect(b.x, baseY - b.height, b.width, b.height + 20);

            // Windows (some lit, some dark)
            const windowRows = Math.floor(b.height / 15);
            const windowCols = Math.floor(b.width / 12);
            for (let row = 1; row < windowRows; row++) {
                for (let col = 1; col < windowCols; col++) {
                    const lit = Math.sin(this.time * 0.5 + b.x + row + col) > 0.3;
                    if (lit) {
                        ctx.fillStyle = `rgba(255, 200, 100, ${0.3 + Math.random() * 0.3})`;
                        ctx.fillRect(
                            b.x + col * 12,
                            baseY - b.height + row * 15,
                            6, 8
                        );
                    }
                }
            }
        }

        // === GROUND / ARENA FLOOR ===
        const groundGrad = ctx.createLinearGradient(0, this.groundY, 0, h);
        groundGrad.addColorStop(0, '#1a1a40');
        groundGrad.addColorStop(1, '#0a0a20');
        ctx.fillStyle = groundGrad;
        ctx.fillRect(0, this.groundY, w, h - this.groundY);

        // === NEON GRID on floor ===
        ctx.strokeStyle = 'rgba(100, 50, 255, 0.15)';
        ctx.lineWidth = 1;

        // Horizontal grid lines with perspective
        for (let i = 0; i < 10; i++) {
            const y = this.groundY + 10 + i * 10;
            const alpha = 0.2 - (i * 0.015);
            ctx.strokeStyle = `rgba(100, 50, 255, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        // Vertical grid lines
        for (let i = 0; i < 25; i++) {
            const x = i * 40;
            ctx.strokeStyle = 'rgba(100, 50, 255, 0.1)';
            ctx.beginPath();
            ctx.moveTo(x, this.groundY);
            ctx.lineTo(x, h);
            ctx.stroke();
        }

        // === MAIN GROUND LINE with GLOW ===
        ctx.strokeStyle = '#6040ff';
        ctx.lineWidth = 3;
        ctx.shadowColor = '#8060ff';
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.moveTo(0, this.groundY);
        ctx.lineTo(w, this.groundY);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // === ARENA BOUNDARIES ===
        // Left glow
        const leftGrad = ctx.createLinearGradient(0, 0, 100, 0);
        leftGrad.addColorStop(0, 'rgba(255, 50, 100, 0.3)');
        leftGrad.addColorStop(1, 'transparent');
        ctx.fillStyle = leftGrad;
        ctx.fillRect(0, this.groundY - 200, 100, 200);

        // Right glow
        const rightGrad = ctx.createLinearGradient(w, 0, w - 100, 0);
        rightGrad.addColorStop(0, 'rgba(0, 200, 255, 0.3)');
        rightGrad.addColorStop(1, 'transparent');
        ctx.fillStyle = rightGrad;
        ctx.fillRect(w - 100, this.groundY - 200, 100, 200);

        // === SPOTLIGHTS ===
        // Left spotlight (red for P1)
        ctx.fillStyle = 'rgba(255, 50, 100, 0.03)';
        ctx.beginPath();
        ctx.moveTo(150, 0);
        ctx.lineTo(50, this.groundY);
        ctx.lineTo(350, this.groundY);
        ctx.closePath();
        ctx.fill();

        // Right spotlight (cyan for P2)
        ctx.fillStyle = 'rgba(0, 200, 255, 0.03)';
        ctx.beginPath();
        ctx.moveTo(w - 150, 0);
        ctx.lineTo(w - 350, this.groundY);
        ctx.lineTo(w - 50, this.groundY);
        ctx.closePath();
        ctx.fill();

        // === CENTER VS MARKER ===
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(w / 2, this.groundY - 120);
        ctx.lineTo(w / 2, this.groundY);
        ctx.stroke();
        ctx.setLineDash([]);

        // VS circle
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(w / 2, this.groundY - 140, 20, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = 'bold 14px Arial';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.textAlign = 'center';
        ctx.fillText('VS', w / 2, this.groundY - 135);

        // === ANIMATED PARTICLES ===
        if (Math.random() < 0.1) {
            this.particles.push({
                x: Math.random() * w,
                y: this.groundY,
                vx: (Math.random() - 0.5) * 0.5,
                vy: -Math.random() * 2 - 0.5,
                life: 100,
                color: Math.random() > 0.5 ? '#ff3366' : '#00d4ff'
            });
        }

        this.particles = this.particles.filter(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.life -= 1;

            if (p.life > 0) {
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.life / 100;
                ctx.beginPath();
                ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
                ctx.fill();
                ctx.globalAlpha = 1;
                return true;
            }
            return false;
        });

        // Draw players
        if (this.player1) this.player1.render(ctx);
        if (this.player2) this.player2.render(ctx);

        ctx.restore();
    }

    destroy() {
        this.stopGameLoop();
        this.stopTimer();
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = Game;
}
