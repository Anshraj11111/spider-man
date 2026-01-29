/**
 * PoseDetection Class - FIXED lean detection + better responsiveness
 */
class PoseDetection {
    constructor(options = {}) {
        this.videoElement = options.videoElement;
        this.canvasElement = options.canvasElement;
        this.onPoseDetected = options.onPoseDetected || (() => { });
        this.onStatusChange = options.onStatusChange || (() => { });

        this.pose = null;
        this.camera = null;
        this.isRunning = false;
        this.currentAction = 'idle';
        this.actionCooldowns = {};

        // TUNED thresholds
        this.thresholds = {
            punchExtend: 0.10,
            kickRaise: 0.06,
            blockCross: 0.15,
            duckHeight: 0.08,
            jumpHeight: 0.06,
            leanThreshold: 0.03,  // MORE SENSITIVE lean
            confidenceMin: 0.4
        };

        this.smoothedLandmarks = null;
        this.smoothingFactor = 0.4;

        this.basePositions = null;
        this.isCalibrated = false;
        this.calibrationFrames = 0;

        // Store movement state
        this.isMovingLeft = false;
        this.isMovingRight = false;

        this.L = {
            NOSE: 0,
            LEFT_SHOULDER: 11,
            RIGHT_SHOULDER: 12,
            LEFT_ELBOW: 13,
            RIGHT_ELBOW: 14,
            LEFT_WRIST: 15,
            RIGHT_WRIST: 16,
            LEFT_HIP: 23,
            RIGHT_HIP: 24,
            LEFT_KNEE: 25,
            RIGHT_KNEE: 26,
            LEFT_ANKLE: 27,
            RIGHT_ANKLE: 28
        };
    }

    async initialize() {
        try {
            this.onStatusChange('Loading pose model...');

            this.pose = new Pose({
                locateFile: (file) => {
                    return `https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/${file}`;
                }
            });

            this.pose.setOptions({
                modelComplexity: 0,
                smoothLandmarks: true,
                enableSegmentation: false,
                smoothSegmentation: false,
                minDetectionConfidence: 0.5,
                minTrackingConfidence: 0.5
            });

            this.pose.onResults(this.onResults.bind(this));

            this.camera = new Camera(this.videoElement, {
                onFrame: async () => {
                    if (this.isRunning && this.pose) {
                        await this.pose.send({ image: this.videoElement });
                    }
                },
                width: 320,
                height: 240
            });

            this.onStatusChange('Ready! Stand still to calibrate.');
            return true;

        } catch (error) {
            console.error('Pose init failed:', error);
            this.onStatusChange('Failed to load. Refresh page.', true);
            return false;
        }
    }

    async start() {
        if (!this.pose || !this.camera) {
            const ok = await this.initialize();
            if (!ok) return false;
        }

        try {
            await this.camera.start();
            this.isRunning = true;
            this.onStatusChange('Calibrating...');
            return true;
        } catch (error) {
            console.error('Camera failed:', error);
            this.onStatusChange('Camera access denied!', true);
            return false;
        }
    }

    stop() {
        this.isRunning = false;
        if (this.camera) this.camera.stop();
    }

    onResults(results) {
        this.drawPose(results);

        if (!results.poseLandmarks) {
            this.onStatusChange('No pose - step back', true);
            return;
        }

        const landmarks = results.poseLandmarks;

        if (!this.isCalibrated) {
            this.calibrationFrames++;
            if (this.calibrationFrames > 20) {
                this.calibrate(landmarks);
            }
            return;
        }

        this.smoothLandmarks(landmarks);

        const action = this.detectAction(this.smoothedLandmarks);

        this.onPoseDetected({ action, landmarks: this.smoothedLandmarks });

        if (action !== 'idle') {
            this.onStatusChange(action.replace('_', ' ').toUpperCase());
        } else {
            this.onStatusChange('Ready');
        }
    }

    calibrate(lm) {
        const L = this.L;

        // Calculate shoulder center as baseline
        const leftShoulder = lm[L.LEFT_SHOULDER];
        const rightShoulder = lm[L.RIGHT_SHOULDER];
        const leftHip = lm[L.LEFT_HIP];
        const rightHip = lm[L.RIGHT_HIP];

        this.basePositions = {
            shoulderY: (leftShoulder.y + rightShoulder.y) / 2,
            hipY: (leftHip.y + rightHip.y) / 2,
            centerX: (leftShoulder.x + rightShoulder.x) / 2,
            shoulderWidth: Math.abs(leftShoulder.x - rightShoulder.x),
            // Store nose X for lean detection
            noseX: lm[L.NOSE].x
        };

        this.isCalibrated = true;
        this.onStatusChange('Calibrated! FIGHT!');
        console.log('Calibrated:', this.basePositions);
    }

    smoothLandmarks(lm) {
        if (!this.smoothedLandmarks) {
            this.smoothedLandmarks = lm.map(l => ({ ...l }));
            return;
        }

        const f = this.smoothingFactor;
        for (let i = 0; i < lm.length; i++) {
            this.smoothedLandmarks[i].x += (lm[i].x - this.smoothedLandmarks[i].x) * f;
            this.smoothedLandmarks[i].y += (lm[i].y - this.smoothedLandmarks[i].y) * f;
            this.smoothedLandmarks[i].visibility = lm[i].visibility;
        }
    }

    detectAction(lm) {
        if (!lm || !this.basePositions) return 'idle';

        const L = this.L;
        const T = this.thresholds;
        const now = Date.now();

        const leftShoulder = lm[L.LEFT_SHOULDER];
        const rightShoulder = lm[L.RIGHT_SHOULDER];
        const leftWrist = lm[L.LEFT_WRIST];
        const rightWrist = lm[L.RIGHT_WRIST];
        const leftElbow = lm[L.LEFT_ELBOW];
        const rightElbow = lm[L.RIGHT_ELBOW];
        const leftHip = lm[L.LEFT_HIP];
        const rightHip = lm[L.RIGHT_HIP];
        const leftKnee = lm[L.LEFT_KNEE];
        const rightKnee = lm[L.RIGHT_KNEE];
        const nose = lm[L.NOSE];

        const shoulderCenterX = (leftShoulder.x + rightShoulder.x) / 2;
        const shoulderCenterY = (leftShoulder.y + rightShoulder.y) / 2;

        const canDoAction = (name, cooldown = 250) => {
            if (this.actionCooldowns[name] && now - this.actionCooldowns[name] < cooldown) {
                return false;
            }
            return true;
        };

        const setAction = (name, cooldown = 250) => {
            this.actionCooldowns[name] = now;
            return name;
        };

        // === BLOCKING === (arms crossed)
        const wristDist = Math.abs(leftWrist.x - rightWrist.x);
        const avgWristY = (leftWrist.y + rightWrist.y) / 2;
        const wristsInFront = avgWristY < shoulderCenterY + 0.05;
        if (wristDist < T.blockCross && wristsInFront) {
            this.isMovingLeft = false;
            this.isMovingRight = false;
            return 'block';
        }

        // === DUCKING === (shoulders lower)
        const shoulderDrop = shoulderCenterY - this.basePositions.shoulderY;
        if (shoulderDrop > T.duckHeight) {
            this.isMovingLeft = false;
            this.isMovingRight = false;
            return 'duck';
        }

        // === JUMPING === (both arms raised high)
        const leftArmUp = leftWrist.y < leftShoulder.y - T.jumpHeight;
        const rightArmUp = rightWrist.y < rightShoulder.y - T.jumpHeight;
        if (leftArmUp && rightArmUp && canDoAction('jump', 600)) {
            this.isMovingLeft = false;
            this.isMovingRight = false;
            return setAction('jump', 600);
        }

        // === PUNCHING ===
        // Right punch: right wrist far from right shoulder (extended outward)
        const rightArmExtended = Math.abs(rightWrist.x - rightShoulder.x) > T.punchExtend + 0.05;
        const rightArmForward = rightWrist.y > rightShoulder.y - 0.15 && rightWrist.y < rightShoulder.y + 0.15;

        if (rightArmExtended && rightArmForward && canDoAction('punch_right', 300)) {
            return setAction('punch_right', 300);
        }

        // Left punch
        const leftArmExtended = Math.abs(leftWrist.x - leftShoulder.x) > T.punchExtend + 0.05;
        const leftArmForward = leftWrist.y > leftShoulder.y - 0.15 && leftWrist.y < leftShoulder.y + 0.15;

        if (leftArmExtended && leftArmForward && canDoAction('punch_left', 300)) {
            return setAction('punch_left', 300);
        }

        // === KICKING ===
        const rightKneeUp = rightHip.y - rightKnee.y > T.kickRaise;
        if (rightKneeUp && canDoAction('kick_right', 450)) {
            return setAction('kick_right', 450);
        }

        const leftKneeUp = leftHip.y - leftKnee.y > T.kickRaise;
        if (leftKneeUp && canDoAction('kick_left', 450)) {
            return setAction('kick_left', 450);
        }

        // === MOVEMENT (LEAN) === - Use nose position relative to baseline
        const noseOffset = nose.x - this.basePositions.noseX;

        // In webcam, moving right in real life shows as left on screen (mirrored)
        if (noseOffset > T.leanThreshold) {
            this.isMovingLeft = true;
            this.isMovingRight = false;
            return 'move_left';  // Lean right in camera = move left in game (mirrored)
        } else if (noseOffset < -T.leanThreshold) {
            this.isMovingLeft = false;
            this.isMovingRight = true;
            return 'move_right'; // Lean left in camera = move right in game (mirrored)
        } else {
            this.isMovingLeft = false;
            this.isMovingRight = false;
        }

        return 'idle';
    }

    drawPose(results) {
        if (!this.canvasElement) return;

        const ctx = this.canvasElement.getContext('2d');
        const w = this.canvasElement.width;
        const h = this.canvasElement.height;

        ctx.clearRect(0, 0, w, h);

        if (!results.poseLandmarks) return;

        // Draw calibration line
        if (this.basePositions) {
            ctx.strokeStyle = 'rgba(255, 255, 0, 0.3)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(this.basePositions.noseX * w, 0);
            ctx.lineTo(this.basePositions.noseX * w, h);
            ctx.stroke();
        }

        ctx.strokeStyle = '#00d4ff';
        ctx.lineWidth = 2;

        const connections = [
            [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
            [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]
        ];

        for (const [i, j] of connections) {
            const a = results.poseLandmarks[i];
            const b = results.poseLandmarks[j];
            if (a.visibility > 0.3 && b.visibility > 0.3) {
                ctx.beginPath();
                ctx.moveTo(a.x * w, a.y * h);
                ctx.lineTo(b.x * w, b.y * h);
                ctx.stroke();
            }
        }

        ctx.fillStyle = '#ff3366';
        for (const lm of results.poseLandmarks) {
            if (lm.visibility > 0.3) {
                ctx.beginPath();
                ctx.arc(lm.x * w, lm.y * h, 4, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Show nose position for lean debugging
        const nose = results.poseLandmarks[0];
        ctx.fillStyle = '#ffff00';
        ctx.beginPath();
        ctx.arc(nose.x * w, nose.y * h, 6, 0, Math.PI * 2);
        ctx.fill();
    }

    recalibrate() {
        this.isCalibrated = false;
        this.calibrationFrames = 0;
        this.basePositions = null;
        this.onStatusChange('Recalibrating...');
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = PoseDetection;
}
