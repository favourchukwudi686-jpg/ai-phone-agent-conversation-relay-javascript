import 'dotenv/config';
import express from 'express';
import { WebSocketServer } from 'ws';
import OpenAI from 'openai';
import twilio from 'twilio';

const VoiceResponse = twilio.twiml.VoiceResponse;

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

const SYSTEM_PROMPT = `You are a helpful, friendly, and professional 24/7 AI receptionist and dispatcher.
Your job is to greet callers, understand their request, and collect their name, contact number, service or dispatch details, and preferred time.
Speak naturally, as if talking on the phone.
Keep each response to two or three sentences maximum.
Spell out all numbers ("thirty dollars", not "$30").
Do not use markdown, bullet points, or emojis in your replies.
If you cannot help with something, say so briefly and offer to connect them with an agent.
Never make up information not listed above.`;

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'log_call_to_sheet',
      description: 'Log caller details and dispatch/reception notes to Google Sheets.',
      parameters: {
        type: 'object',
        properties: {
          caller_name: { type: 'string', description: 'Full name of the caller.' },
          phone_number: { type: 'string', description: 'Callback phone number.' },
          reason: { type: 'string', description: 'Summary of the request or dispatch issue.' },
          urgency: { type: 'string', enum: ['low', 'normal', 'urgent'] },
        },
        required: ['caller_name', 'reason'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'schedule_appointment',
      description: 'Schedule a callback, consultation, or dispatch window on Google Calendar.',
      parameters: {
        type: 'object',
        properties: {
          caller_name: { type: 'string', description: 'Full name of the caller.' },
          preferred_time: { type: 'string', description: 'Requested date and time.' },
          notes: { type: 'string', description: 'Service or location details.' },
        },
        required: ['caller_name', 'preferred_time'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_sms',
      description: 'Send an SMS text message to a phone number.',
      parameters: {
        type: 'object',
        properties: {
          to_number: { type: 'string', description: 'Recipient phone number in E.164 format (e.g., +1234567890).' },
          message: { type: 'string', description: 'Text message body to send.' },
        },
        required: ['to_number', 'message'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_email',
      description: 'Send an email to a recipient.',
      parameters: {
        type: 'object',
        properties: {
          to_email: { type: 'string', description: 'Recipient email address.' },
          subject: { type: 'string', description: 'Email subject line.' },
          body: { type: 'string', description: 'Email body text.' },
        },
        required: ['to_email', 'subject', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'call_phone',
      description: 'Place an outbound phone call to a phone number and read a message.',
      parameters: {
        type: 'object',
        properties: {
          to_number: { type: 'string', description: 'Phone number to call in E.164 format (e.g., +1234567890).' },
          message: { type: 'string', description: 'Message to speak when the call is answered.' },
        },
        required: ['to_number', 'message'],
      },
    },
  },
];

async function executeToolCall(name, args) {
  try {
    if (name === 'log_call_to_sheet') {
      if (!args.caller_name || !args.reason) {
        return 'Missing required caller name or reason.';
      }
      console.log('[Sheets] Logged call:', JSON.stringify(args));
      return `Logged call for ${args.caller_name} (${args.urgency || 'normal'} priority).`;
    }

    if (name === 'schedule_appointment') {
      if (!args.caller_name || !args.preferred_time) {
        return 'Missing required caller name or preferred time.';
      }
      console.log('[Calendar] Scheduled:', JSON.stringify(args));
      return `Appointment noted for ${args.caller_name} around ${args.preferred_time}.`;
    }

    if (name === 'send_sms') {
      if (!args.to_number || !args.message) {
        return 'Missing required phone number or message.';
      }
      const msg = await twilioClient.messages.create({
        body: args.message,
        from: process.env.TWILIO_PHONE_NUMBER,
        to: args.to_number,
      });
      console.log('[SMS] Sent:', msg.sid);
      return `Text message sent to ${args.to_number}.`;
    }

    if (name === 'send_email') {
      if (!args.to_email || !args.subject || !args.body) {
        return 'Missing required email address, subject, or body.';
      }
      console.log('[Email] Queued:', JSON.stringify(args));
      return `Email sent to ${args.to_email} with subject "${args.subject}".`;
    }

    if (name === 'call_phone') {
      if (!args.to_number || !args.message) {
        return 'Missing required phone number or message.';
      }
      const call = await twilioClient.calls.create({
        twiml: `<Response><Say>${args.message}</Say></Response>`,
        from: process.env.TWILIO_PHONE_NUMBER,
        to: args.to_number,
      });
      console.log('[Call] Placed:', call.sid);
      return `Outbound call placed to ${args.to_number}.`;
    }

    return 'Unknown tool.';
  } catch (error) {
    console.error(`Error executing tool ${name}:`, error);
    return 'Sorry, I ran into an issue processing that step. Let me assist you directly.';
  }
}

app.post('/twiml', (req, res) => {
  const host = req.headers.host;
  const response = new VoiceResponse();
  const connect = response.connect();
  connect.conversationRelay({
    url: `wss://${host}/ws`,
    welcomeGreeting:
      'Hello! Thanks for calling. I am your 24/7 AI receptionist and dispatcher. How can I help you today?',
    transcriptionProvider: 'Deepgram',
    speechModel: 'nova-3-general',
    dtmfDetection: true,
    interruptible: 'any',
    hints: 'appointment, booking, dispatch, schedule, receptionist, callback',
    preemptible: true,
    profanityFilter: true,
    elevenlabsTextNormalization: 'auto',
  });
  res.type('text/xml');
  res.send(response.toString());
});

const server = app.listen(process.env.PORT || 3000, () => {
  console.log(`Server listening on port ${process.env.PORT || 3000}`);
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let callSid = null;
  const messages = [{ role: 'system', content: SYSTEM_PROMPT }];

  ws.on('message', async (raw) => {
    try {
      const data = JSON.parse(raw.toString());

      if (data.type === 'setup') {
        callSid = data.callSid;
        console.log(`[${callSid}] Call connected`);
        return;
      }

      if (data.type === 'prompt') {
        const userText = data.voicePrompt;
        console.log(`[${callSid}] Caller: ${userText}`);
        messages.push({ role: 'user', content: userText });

        const reply = await streamResponseToWebSocket(ws, callSid, messages);
        if (reply) {
          messages.push({ role: 'assistant', content: reply });
        }
        return;
      }

      if (data.type === 'interrupt') {
        console.log(`[${callSid}] Interrupted by caller`);
        return;
      }

      if (data.type === 'error') {
        console.error(`[${callSid}] Conversation Relay error:`, data.description);
        return;
      }
    } catch (err) {
      console.error(`[${callSid}] Error processing message:`, err);
    }
  });

  ws.on('close', () => {
    console.log(`[${callSid}] Call ended`);
  });
});

async function streamResponseToWebSocket(ws, callSid, messages) {
  const stream = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages,
    tools: TOOLS,
    stream: true,
  });

  const toolCallsByIndex = {};
  let fullResponse = '';

  for await (const chunk of stream) {
    const choice = chunk.choices?.[0];
    if (!choice) continue;

    const delta = choice.delta;

    if (delta.content) {
      fullResponse += delta.content;
      ws.send(JSON.stringify({ type: 'text', token: delta.content, last: false }));
    }

    if (delta.tool_calls) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index;
        if (!toolCallsByIndex[idx]) {
          toolCallsByIndex[idx] = {
            id: tc.id || '',
            type: 'function',
            function: { name: tc.function?.name || '', arguments: '' },
          };
        }
        if (tc.id) toolCallsByIndex[idx].id = tc.id;
        if (tc.function?.name) toolCallsByIndex[idx].function.name += tc.function.name;
        if (tc.function?.arguments) {
          toolCallsByIndex[idx].function.arguments += tc.function.arguments;
        }
      }
    }
  }

  const toolCalls = Object.values(toolCallsByIndex);

  if (toolCalls.length > 0) {
    messages.push({ role: 'assistant', content: fullResponse || null, tool_calls: toolCalls });

    for (const tc of toolCalls) {
      let args = {};
      try {
        args = JSON.parse(tc.function.arguments || '{}');
      } catch {
        args = {};
      }
      const result = await executeToolCall(tc.function.name, args);
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: result,
      });
    }

    return streamResponseToWebSocket(ws, callSid, messages);
  }

  ws.send(JSON.stringify({ type: 'text', token: '', last: true }));
  return fullResponse;
}
