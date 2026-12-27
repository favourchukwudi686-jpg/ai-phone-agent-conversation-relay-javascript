# AI Voice Receptionist & Dispatcher

An autonomous, 24/7 conversational voice agent built with Twilio Conversation Relay and OpenAI, designed to automate scheduling, answer FAQs, and log dispatch notes.

---

## The Problem

Traditional phone lines leave callers stuck in phone trees, staff overwhelmed by routine inquiries, and missed appointments due to lack of instant response.

## The Solution

A voice-first AI agent that bridges the gap between human callers and backend systems. It answers instantly, handles interruptions naturally, and executes tasks in real time.

## Architecture Flow

```mermaid
graph LR
    Caller[Caller] -->|Voice Call| Twilio[Twilio Voice & Conversation Relay]
    Twilio -->|WebSocket Audio| WSS[Node.js WebSocket Server]
    WSS -->|API Requests| OpenAI[OpenAI API GPT-4o-mini]
    OpenAI -->|Tool Calls| Tools[Google Sheets & Calendar]
    WSS -->|SMS Confirmation| Twilio
    Twilio -->|Text-to-Speech| Caller
```

## Key Capabilities

* **24/7 Availability:** Never misses a call; schedules callbacks and consultations automatically.
* **Omnichannel Workflow:** Logs caller details to Google Sheets and immediately sends an SMS confirmation.
* **Dynamic Intelligence:** Queries custom knowledge on the fly to handle complex, non-scripted questions.
* **Low-Latency Communication:** Leverages Deepgram transcription and Nova-3 for rapid, natural voice streaming.

## Setup Instructions (for Judges)

### Prerequisites
* Node.js installed locally.
* Twilio account with Conversation Relay enabled.
* OpenAI API key.

### Steps
1. **Clone or Fork:** Copy this public repository.
2. **Install Dependencies:** Run `npm install`.
3. **Configure Environment:** Create a `.env` file based on `.env.example` and add your `OPENAI_API_KEY`.
4. **Start Server:** Run `node index.js`.
5. **Connect Twilio:** In your Twilio Console, set your phone number's Voice webhook to `https://<YOUR-HOST>/twiml`.
6. **Test Live:** Dial your Twilio number, experience the automated greeting, and watch the tools log your data in real time.
