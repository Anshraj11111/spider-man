/**
 * StickFigure Class - FUN version with FLIPS!
 * Backflip/frontflip on jumps, stable physics, impactful combat
 */
class StickFigure {
    constructor(options = {}) {
        this.x = options.x || 200;
        this.y = options.y || 350;
        this.facing = options.facing || 1;

        this.isPlayer1 = options.isPlayer1 !== false;
        this.color = options.color || (this.isPlayer1 ? '#ff3366' : '#00d4ff');
        this.glowColor = this.isPlayer1 ? 'rgba(255, 51, 102, 0.6)' : 'rgba(0, 212, 255, 0.6)';

        // Health
        this.maxHealth = 100;
        this.health = this.maxHealth;

        // Arena bounds - STRICT
        this.groundY = options.groundY || 400;
        this.minX = options.minX || 80;
        this.maxX = options.maxX || 920;
        this.minY = 200;

        // Physics - STABLE
        this.velocityX = 0;
        this.velocityY = 0;
        this.gravity = 2.5;
        this.jumpForce = -16;  // Slightly higher for flip time
        this.moveSpeed = 5;

        // State
        this.isOnGround = true;
        this.isBlocking = false;
        this.isDucking = false;
        this.isHit = false;
        this.hitStunTimer = 0;
        this.invincibleTimer = 0;

        // FLIP animation
        this.flipRotation = 0;       // Current rotation in radians
        this.flipDirection = 0;       // 1 = frontflip, -1 = backflip
        this.isFlipping = false;
        this.jumpStartX = 0;

        // Combat
        this.attackType = null;
        this.attackTimer = 0;
        this.attackDuration = 0;
        this.hasHitThisAttack = false;
        this.comboCount = 0;
        this.lastHitTime = 0;

        // Animation
        this.animTimer = 0;
        this.punchExtend = 0;
        this.kickExtend = 0;

        // Hit detection
        this.hitbox = null;
        this.hurtbox = { x: 0, y: 0, width: 50, height: 120 };

        // Stats
        this.stats = { hitsLanded: 0, damageDealt: 0, blocksSuccessful: 0, maxCombo: 0 };

        // Visual effects
        this.effects = [];
        this.hitFlash = 0;
        this.shake = { x: 0, y: 0 };

        // Trail for flips
        this.trail = [];
    }

    update(dt = 16) {
        this.animTimer += dt;

        // Timers
        if (this.hitStunTimer > 0) {
            this.hitStunTimer -= dt;
            if (this.hitStunTimer <= 0) this.isHit = false;
        }
        if (this.invincibleTimer > 0) this.invincibleTimer -= dt;
        if (this.hitFlash > 0) this.hitFlash -= dt;

        // Shake decay
        this.shake.x *= 0.8;
        this.shake.y *= 0.8;

        // GRAVITY
        if (!this.isOnGround) {
            this.velocityY += this.gravity;
            this.velocityY = Math.min(this.velocityY, 15);

            // FLIP rotation during jump
            if (this.isFlipping) {
                // Rotate based on direction
                this.flipRotation += this.flipDirection * 0.25;

                // Add to trail
                if (this.animTimer % 3 === 0) {
                    this.trail.push({
                        x: this.x,
                        y: this.y,
                        rotation: this.flipRotation,
                        life: 150
                    });
                }
            }
        }

        // Movement
        this.x += this.velocityX;
        this.y += this.velocityY;

        // Friction
        this.velocityX *= 0.85;
        if (Math.abs(this.velocityX) < 0.3) this.velocityX = 0;

        // GROUND
        if (this.y >= this.groundY) {
            this.y = this.groundY;
            this.velocityY = 0;
            this.isOnGround = true;

            // End flip on landing
            if (this.isFlipping) {
                this.isFlipping = false;
                this.flipRotation = 0;
                this.addEffect('LAND!', '#0f0');
            }
        }

        // Ceiling
        if (this.y < this.minY) {
            this.y = this.minY;
            this.velocityY = Math.abs(this.velocityY) * 0.5;
        }

        // Walls
        this.x = Math.max(this.minX, Math.min(this.maxX, this.x));

        // Attack animation
        if (this.attackTimer > 0) {
            this.attackTimer -= dt;
            this.updateAttack();
            if (this.attackTimer <= 0) this.endAttack();
        } else {
            this.punchExtend *= 0.7;
            this.kickExtend *= 0.7;
        }

        // Update hurtbox
        this.updateHurtbox();

        // Combo timeout
        if (Date.now() - this.lastHitTime > 2000) {
            this.comboCount = 0;
        }

        // Update effects
        this.effects = this.effects.filter(e => {
            e.life -= dt;
            e.y -= 1.5;
            return e.life > 0;
        });

        // Update trail
        this.trail = this.trail.filter(t => {
            t.life -= dt;
            return t.life > 0;
        });
    }

    updateAttack() {
        const progress = 1 - (this.attackTimer / this.attackDuration);

        if (progress > 0.2 && progress < 0.6 && !this.hasHitThisAttack) {
            this.createHitbox();
        } else {
            this.hitbox = null;
        }

        if (this.attackType?.includes('punch')) {
            if (progress < 0.3) {
                this.punchExtend = progress / 0.3 * 55;
            } else if (progress < 0.6) {
                this.punchExtend = 55;
            } else {
                this.punchExtend = 55 * (1 - (progress - 0.6) / 0.4);
            }
        } else if (this.attackType?.includes('kick')) {
            if (progress < 0.3) {
                this.kickExtend = progress / 0.3 * 65;
            } else if (progress < 0.6) {
                this.kickExtend = 65;
            } else {
                this.kickExtend = 65 * (1 - (progress - 0.6) / 0.4);
            }
        }
    }

    createHitbox() {
        const reach = this.attackType?.includes('kick') ? 70 : 55;
        const yOffset = this.attackType?.includes('kick') ? -20 : -50;
        const size = this.attackType?.includes('kick') ? 50 : 40;

        this.hitbox = {
            x: this.x + (reach * this.facing) - size / 2,
            y: this.y + yOffset,
            width: size,
            height: size,
            damage: this.attackType?.includes('kick') ? 12 : 8,
            knockback: this.attackType?.includes('kick') ? 8 : 5,
            type: this.attackType
        };
    }

    updateHurtbox() {
        const h = this.isDucking ? 60 : 120;
        const yOff = this.isDucking ? -30 : -70;
        this.hurtbox = { x: this.x - 25, y: this.y + yOff, width: 50, height: h };
    }

    // ACTIONS
    move(dir) {
        if (this.hitStunTimer > 0 || this.isBlocking) return;
        this.velocityX = dir * this.moveSpeed;
    }

    jump() {
        if (!this.isOnGround || this.hitStunTimer > 0) return;

        this.velocityY = this.jumpForce;
        this.isOnGround = false;
        this.jumpStartX = this.x;

        // Start flip based on current movement direction
        this.isFlipping = true;
        this.flipRotation = 0;

        // Frontflip if moving towards opponent (facing direction), backflip otherwise
        if (this.velocityX * this.facing > 0) {
            this.flipDirection = 1;  // Frontflip
            this.addEffect('FRONTFLIP!', '#0ff');
        } else if (this.velocityX * this.facing < 0) {
            this.flipDirection = -1; // Backflip
            this.addEffect('BACKFLIP!', '#f0f');
        } else {
            // Neutral jump - small flip towards facing
            this.flipDirection = this.facing * 0.5;
            this.addEffect('JUMP!', '#0f0');
        }
    }

    duck(val) {
        if (this.hitStunTimer > 0) return;
        if (val && !this.isDucking) {
            this.addEffect('DUCK!', '#ff0');
        }
        this.isDucking = val;
    }

    block(val) {
        if (this.hitStunTimer > 0) return;
        this.isBlocking = val;
    }

    attack(type) {
        if (this.attackTimer > 0 || this.hitStunTimer > 0 || this.isBlocking) return;

        this.attackType = type;
        this.attackTimer = type.includes('kick') ? 350 : 250;
        this.attackDuration = this.attackTimer;
        this.hasHitThisAttack = false;
        this.punchExtend = 0;
        this.kickExtend = 0;
    }

    endAttack() {
        this.attackType = null;
        this.attackTimer = 0;
        this.hitbox = null;
        this.hasHitThisAttack = false;
    }

    takeDamage(damage, knockback = 0, attacker = null) {
        if (this.invincibleTimer > 0) return 0;

        let actualDamage = damage;

        if (this.isBlocking) {
            actualDamage = Math.floor(damage * 0.1);
            knockback *= 0.2;
            this.stats.blocksSuccessful++;
            this.addEffect('BLOCK!', '#0ff');
            this.shake = { x: 3, y: 0 };
        } else {
            this.isHit = true;
            this.hitStunTimer = 350;
            this.hitFlash = 150;
            this.invincibleTimer = 200;

            if (this.attackTimer > 0) this.endAttack();

            const knockDir = attacker ? (attacker.x < this.x ? 1 : -1) : -this.facing;
            this.velocityX = knockback * knockDir * 0.8;

            this.shake = { x: 10, y: 5 };
            this.addEffect('HIT!', '#ff0');
        }

        this.health = Math.max(0, this.health - actualDamage);
        return actualDamage;
    }

    registerHit() {
        this.hasHitThisAttack = true;
        this.hitbox = null;

        const now = Date.now();
        if (now - this.lastHitTime < 1500) {
            this.comboCount++;
            if (this.comboCount > this.stats.maxCombo) {
                this.stats.maxCombo = this.comboCount;
            }
            if (this.comboCount >= 3) {
                this.addEffect(`${this.comboCount}x COMBO!`, '#f0f');
            }
        } else {
            this.comboCount = 1;
        }
        this.lastHitTime = now;
    }

    addEffect(text, color) {
        this.effects.push({
            text, color,
            x: this.x,
            y: this.y - 90 - Math.random() * 20,
            life: 600
        });
    }

    setPoseFromLandmarks(poseData) {
        if (!poseData || !poseData.action) return;

        const action = poseData.action;

        if (action !== 'block') this.isBlocking = false;
        if (action !== 'duck') this.isDucking = false;

        switch (action) {
            case 'punch_right':
            case 'punch_left':
            case 'kick_right':
            case 'kick_left':
                this.attack(action);
                break;
            case 'block':
                this.block(true);
                break;
            case 'duck':
                this.duck(true);
                break;
            case 'jump':
                this.jump();
                break;
            case 'move_left':
                this.move(-1);
                break;
            case 'move_right':
                this.move(1);
                break;
        }
    }

    render(ctx) {
        ctx.save();

        // Shake
        ctx.translate(this.shake.x * (Math.random() - 0.5), this.shake.y * (Math.random() - 0.5));

        // Draw trail first (behind character)
        for (const t of this.trail) {
            const alpha = t.life / 150;
            ctx.save();
            ctx.globalAlpha = alpha * 0.4;
            ctx.translate(t.x, t.y - 30);
            ctx.rotate(t.rotation);
            ctx.strokeStyle = this.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(0, -35);
            ctx.lineTo(0, 25);
            ctx.stroke();
            ctx.restore();
        }

        // Hit flash
        if (this.hitFlash > 0) {
            ctx.filter = 'brightness(2) saturate(0)';
        }

        // Blink
        if (this.invincibleTimer > 0 && Math.floor(this.invincibleTimer / 50) % 2 === 0) {
            ctx.globalAlpha = 0.4;
        }

        const px = this.x;
        const py = this.y;
        const f = this.facing;

        // APPLY FLIP ROTATION
        ctx.translate(px, py - 30);
        if (this.isFlipping && !this.isOnGround) {
            ctx.rotate(this.flipRotation);
        }
        ctx.translate(-px, -(py - 30));

        // Glow
        ctx.shadowColor = this.glowColor;
        ctx.shadowBlur = 20;
        ctx.strokeStyle = this.color;
        ctx.fillStyle = this.color;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';

        // Pose calculation
        let headY = -65;
        let bodyLean = 0;
        let legSpread = 12;

        if (this.isHit) {
            bodyLean = -15 * f;
            headY = -60;
        } else if (this.isDucking) {
            headY = -25;
            legSpread = 35;
        } else if (this.isBlocking) {
            // blocking pose handled in arms
        } else if (!this.isOnGround) {
            legSpread = 25;
            headY = -60; // Tuck position
        }

        // SHADOW (only when grounded)
        if (this.isOnGround) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(px, this.groundY + 5, 25, 8, 0, 0, Math.PI * 2);
            ctx.fill();
        } else {
            // Smaller shadow when in air
            ctx.shadowBlur = 0;
            ctx.fillStyle = 'rgba(0,0,0,0.15)';
            const shadowScale = 1 - Math.min(0.5, (this.groundY - this.y) / 200);
            ctx.beginPath();
            ctx.ellipse(px, this.groundY + 3, 20 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.shadowColor = this.glowColor;
        ctx.shadowBlur = 20;
        ctx.fillStyle = this.color;

        // HEAD
        ctx.beginPath();
        ctx.arc(px + bodyLean, py + headY, 14, 0, Math.PI * 2);
        ctx.stroke();

        // Eyes
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(px + bodyLean + f * 4, py + headY - 3, 3, 0, Math.PI * 2);
        ctx.arc(px + bodyLean + f * 10, py + headY - 3, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowColor = this.glowColor;
        ctx.shadowBlur = 20;
        ctx.strokeStyle = this.color;
        ctx.fillStyle = this.color;

        // BODY
        const bodyTop = py + headY + 14;
        const bodyBottom = this.isDucking ? py - 5 : py - 5;

        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(px + bodyLean, bodyTop);
        ctx.lineTo(px + bodyLean * 0.5, bodyBottom);
        ctx.stroke();

        // ARMS
        ctx.lineWidth = 5;
        const shoulderY = bodyTop + 5;

        let lArmX = px - 20;
        let lArmY = shoulderY + 25;
        let rArmX = px + 20;
        let rArmY = shoulderY + 25;

        if (this.isBlocking) {
            lArmX = px + f * 10;
            lArmY = shoulderY - 10;
            rArmX = px + f * 15;
            rArmY = shoulderY + 5;
        } else if (!this.isOnGround && this.isFlipping) {
            // Arms tucked during flip
            lArmX = px - 10;
            lArmY = shoulderY - 5;
            rArmX = px + 10;
            rArmY = shoulderY - 5;
        } else if (this.punchExtend > 0) {
            if (this.attackType === 'punch_right') {
                rArmX = px + this.punchExtend * f;
                rArmY = shoulderY;
            } else {
                lArmX = px + this.punchExtend * f;
                lArmY = shoulderY;
            }
        }

        // Draw arms
        ctx.beginPath();
        ctx.moveTo(px + bodyLean - 8, shoulderY);
        ctx.lineTo(lArmX + bodyLean, lArmY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(px + bodyLean + 8, shoulderY);
        ctx.lineTo(rArmX + bodyLean, rArmY);
        ctx.stroke();

        // Fists
        ctx.beginPath();
        ctx.arc(lArmX + bodyLean, lArmY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rArmX + bodyLean, rArmY, 7, 0, Math.PI * 2);
        ctx.fill();

        // LEGS
        ctx.lineWidth = 6;
        const hipY = bodyBottom;

        let lFootX = px - legSpread;
        let lFootY = py + 60;
        let rFootX = px + legSpread;
        let rFootY = py + 60;

        if (!this.isOnGround && this.isFlipping) {
            // Legs tucked during flip
            lFootX = px - 15;
            lFootY = py + 30;
            rFootX = px + 15;
            rFootY = py + 30;
        } else if (this.kickExtend > 0) {
            if (this.attackType === 'kick_right') {
                rFootX = px + this.kickExtend * f;
                rFootY = py;
            } else {
                lFootX = px + this.kickExtend * f;
                lFootY = py;
            }
        }

        // Draw legs
        ctx.beginPath();
        ctx.moveTo(px + bodyLean * 0.5 - 5, hipY);
        ctx.lineTo(lFootX, lFootY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(px + bodyLean * 0.5 + 5, hipY);
        ctx.lineTo(rFootX, rFootY);
        ctx.stroke();

        // Feet
        ctx.beginPath();
        ctx.arc(lFootX, lFootY, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rFootX, rFootY, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.filter = 'none';
        ctx.shadowBlur = 0;

        // Effects
        ctx.setTransform(1, 0, 0, 1, 0, 0); // Reset transform for effects
        for (const e of this.effects) {
            const alpha = e.life / 600;
            ctx.globalAlpha = alpha;
            ctx.font = 'bold 22px Arial, sans-serif';
            ctx.fillStyle = e.color;
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 3;
            ctx.textAlign = 'center';
            ctx.strokeText(e.text, e.x, e.y);
            ctx.fillText(e.text, e.x, e.y);
        }

        ctx.restore();
    }

    reset(x, facing) {
        this.x = x || this.x;
        this.y = this.groundY;
        this.facing = facing || this.facing;
        this.velocityX = 0;
        this.velocityY = 0;
        this.isOnGround = true;
        this.health = this.maxHealth;
        this.isBlocking = false;
        this.isDucking = false;
        this.isHit = false;
        this.hitStunTimer = 0;
        this.invincibleTimer = 0;
        this.hitFlash = 0;
        this.attackType = null;
        this.attackTimer = 0;
        this.hitbox = null;
        this.hasHitThisAttack = false;
        this.punchExtend = 0;
        this.kickExtend = 0;
        this.comboCount = 0;
        this.flipRotation = 0;
        this.isFlipping = false;
        this.flipDirection = 0;
        this.effects = [];
        this.trail = [];
        this.shake = { x: 0, y: 0 };
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = StickFigure;
}
