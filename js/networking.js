/**
 * Networking Class - Handles WebRTC peer-to-peer connections using PeerJS
 * IMPROVED: Better connection handling and debugging
 */
class Networking {
    constructor(options = {}) {
        this.onConnectionChange = options.onConnectionChange || (() => { });
        this.onGameData = options.onGameData || (() => { });
        this.onError = options.onError || (() => { });
        this.onOpponentJoined = options.onOpponentJoined || (() => { });

        this.peer = null;
        this.connection = null;
        this.isHost = false;
        this.isConnected = false;
        this.roomCode = null;
        this.playerId = null;

        // Connection state
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 3;
        this.lastHeartbeat = Date.now();

        // Throttle sends to reduce lag
        this.lastSendTime = 0;
        this.minSendInterval = 50; // 20 FPS max for network
    }

    /**
     * Generate a random room code
     */
    generateRoomCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 4; i++) { // Shorter 4-char code
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return code;
    }

    /**
     * Host a new game
     */
    async hostGame() {
        return new Promise((resolve, reject) => {
            try {
                this.roomCode = this.generateRoomCode();
                this.isHost = true;
                this.playerId = 'P1';

                console.log('🎮 Creating room:', this.roomCode);

                // Create peer with room code as ID
                this.peer = new Peer('sf-' + this.roomCode, {
                    debug: 2, // More verbose logging
                    config: {
                        iceServers: [
                            { urls: 'stun:stun.l.google.com:19302' },
                            { urls: 'stun:stun1.l.google.com:19302' }
                        ]
                    }
                });

                this.peer.on('open', (id) => {
                    console.log('✅ Host peer opened:', id);
                    this.onConnectionChange('waiting', `Room: ${this.roomCode}`);
                    resolve(this.roomCode);
                });

                this.peer.on('connection', (conn) => {
                    console.log('🔗 Player connecting:', conn.peer);
                    this.setupConnection(conn);
                });

                this.peer.on('error', (err) => {
                    console.error('❌ Peer error:', err.type, err);
                    if (err.type === 'unavailable-id') {
                        // Room code taken, try again
                        this.peer.destroy();
                        this.roomCode = this.generateRoomCode();
                        setTimeout(() => {
                            this.hostGame().then(resolve).catch(reject);
                        }, 500);
                    } else {
                        this.onError(`Error: ${err.type}`);
                        reject(err);
                    }
                });

                this.peer.on('disconnected', () => {
                    console.log('⚠️ Peer disconnected, reconnecting...');
                    this.peer.reconnect();
                });

            } catch (error) {
                console.error('Failed to host:', error);
                reject(error);
            }
        });
    }

    /**
     * Join an existing game
     */
    async joinGame(roomCode) {
        return new Promise((resolve, reject) => {
            try {
                this.roomCode = roomCode.toUpperCase().trim();
                this.isHost = false;
                this.playerId = 'P2';

                console.log('🎯 Joining room:', this.roomCode);
                this.onConnectionChange('connecting', 'Connecting...');

                // Create peer with random ID
                this.peer = new Peer(undefined, {
                    debug: 2,
                    config: {
                        iceServers: [
                            { urls: 'stun:stun.l.google.com:19302' },
                            { urls: 'stun:stun1.l.google.com:19302' }
                        ]
                    }
                });

                this.peer.on('open', (myId) => {
                    console.log('✅ Client peer opened:', myId);

                    // Connect to host
                    const hostId = 'sf-' + this.roomCode;
                    console.log('🔗 Connecting to host:', hostId);

                    const conn = this.peer.connect(hostId, {
                        reliable: true,
                        serialization: 'json'
                    });

                    if (!conn) {
                        this.onError('Failed to create connection');
                        reject(new Error('Connection failed'));
                        return;
                    }

                    // Set up connection
                    this.setupConnection(conn);

                    conn.on('open', () => {
                        console.log('✅ Connected to host!');
                        resolve(true);
                    });

                    conn.on('error', (err) => {
                        console.error('❌ Connection error:', err);
                        this.onError('Connection failed');
                        reject(err);
                    });
                });

                this.peer.on('error', (err) => {
                    console.error('❌ Peer error:', err.type, err);
                    if (err.type === 'peer-unavailable') {
                        this.onError('Game not found. Check code.');
                    } else {
                        this.onError(`Error: ${err.type}`);
                    }
                    reject(err);
                });

                // Timeout
                setTimeout(() => {
                    if (!this.isConnected) {
                        console.error('⏱️ Connection timeout');
                        this.onError('Connection timeout');
                        reject(new Error('Timeout'));
                    }
                }, 15000);

            } catch (error) {
                console.error('Failed to join:', error);
                reject(error);
            }
        });
    }

    /**
     * Set up connection handlers
     */
    setupConnection(conn) {
        this.connection = conn;

        conn.on('open', () => {
            console.log('✅ Connection open!');
            this.isConnected = true;
            this.onConnectionChange('connected', 'Connected!');
            this.onOpponentJoined();

            // Send handshake
            this.send({
                type: 'handshake',
                id: this.playerId,
                time: Date.now()
            });
        });

        conn.on('data', (data) => {
            this.handleData(data);
        });

        conn.on('close', () => {
            console.log('❌ Connection closed');
            this.isConnected = false;
            this.onConnectionChange('disconnected', 'Opponent left');
        });

        conn.on('error', (err) => {
            console.error('Connection error:', err);
        });
    }

    /**
     * Handle received data
     */
    handleData(data) {
        if (!data) return;

        this.lastHeartbeat = Date.now();

        // Route to game
        if (data.type === 'handshake') {
            console.log('🤝 Handshake from:', data.id);
        } else {
            this.onGameData(data);
        }
    }

    /**
     * Send data (with throttling)
     */
    send(data) {
        if (!this.connection || !this.isConnected) return false;

        const now = Date.now();

        // Throttle gameState updates
        if (data.type === 'gameState') {
            if (now - this.lastSendTime < this.minSendInterval) {
                return false;
            }
            this.lastSendTime = now;
        }

        try {
            this.connection.send(data);
            return true;
        } catch (e) {
            console.error('Send failed:', e);
            return false;
        }
    }

    /**
     * Send pose to opponent
     */
    sendPose(poseData) {
        this.send({
            type: 'pose',
            action: poseData.action
        });
    }

    /**
     * Send game state
     */
    sendGameState(state) {
        this.send({
            type: 'gameState',
            ...state
        });
    }

    /**
     * Send damage event
     */
    sendDamage(data) {
        this.send({
            type: 'damage',
            ...data
        });
    }

    /**
     * Send game over
     */
    sendGameOver(data) {
        this.send({
            type: 'gameOver',
            ...data
        });
    }

    /**
     * Send rematch request
     */
    sendRematchRequest() {
        this.send({
            type: 'rematch',
            request: true
        });
    }

    /**
     * Disconnect
     */
    disconnect() {
        if (this.connection) {
            this.connection.close();
            this.connection = null;
        }
        if (this.peer) {
            this.peer.destroy();
            this.peer = null;
        }
        this.isConnected = false;
    }

    /**
     * Get info
     */
    getInfo() {
        return {
            isHost: this.isHost,
            isConnected: this.isConnected,
            roomCode: this.roomCode,
            playerId: this.playerId
        };
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = Networking;
}
