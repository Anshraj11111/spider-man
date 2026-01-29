# 🥊 Stick Fighter PVP

A multiplayer stick figure fighting game where players control their characters using webcam pose detection!

## Features

- **Real-time Pose Detection**: Uses MediaPipe Pose to track your body movements
- **Multiplayer Support**: Host or join games using WebRTC peer-to-peer connections
- **Intuitive Controls**: Your movements = your fighter's movements
  - Punch with your arms
  - Kick with your legs
  - Block by crossing your arms
  - Duck by crouching
  - Jump by raising your arms

## How to Play

### Hosting a Game
1. Click "Host Game"
2. Share the generated room code with your opponent
3. Wait for them to join
4. Fight!

### Joining a Game
1. Enter the room code from your opponent
2. Click "Join Game"
3. Fight!

## Controls Mapping

| Body Movement | Game Action |
|--------------|-------------|
| Extend right arm forward | Right punch |
| Extend left arm forward | Left punch |
| Raise right leg | Right kick |
| Raise left leg | Left kick |
| Cross arms in front | Block |
| Crouch down | Duck |
| Raise both arms up | Jump |
| Lean left/right | Move left/right |

## Tech Stack

- **Frontend**: HTML5 Canvas, Vanilla JavaScript
- **Pose Detection**: MediaPipe Pose
- **Networking**: PeerJS (WebRTC wrapper)
- **Signaling**: PeerJS Cloud Server

## Setup

1. Open `index.html` in a modern browser
2. Allow camera permissions
3. Host or join a game!

## Requirements

- Modern browser with WebRTC support (Chrome, Firefox, Edge)
- Webcam
- Good lighting for pose detection
