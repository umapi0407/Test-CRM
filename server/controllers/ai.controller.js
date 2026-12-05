const axios = require('axios');
const { AiFlow, AiExecutionLog, Workflow } = require('../models');
const logger = require('../utils/logger');

// Retrieve AI Flow Settings
exports.getAiSettings = async (req, res) => {
  try {
    const userId = req.userId;
    const flowId = req.query.flowId;
    let flow;

    if (flowId) {
      flow = await AiFlow.findOne({ _id: flowId, userId });
    } else {
      flow = await AiFlow.findOne({ userId, isActive: true });
      if (!flow) {
        flow = await AiFlow.findOne({ userId }).sort({ updatedAt: -1 });
      }
    }

    // If no flow exists yet, return a working default three-node visual template
    if (!flow) {
      const defaultNodes = [
        {
          id: 'trigger',
          type: 'whatsapp_trigger',
          position: { x: 100, y: 150 },
          data: {
            label: 'WhatsApp Trigger',
            description: 'Triggers on incoming messages'
          }
        },
        {
          id: 'ai_llm',
          type: 'ai_llm',
          position: { x: 420, y: 150 },
          data: {
            label: 'AI / LLM Node',
            provider: 'gemini',
            model: 'gemini-1.5-flash',
            apiKey: '',
            systemPrompt: 'You are a helpful assistant. Keep your answers short.',
            userPrompt: '{{message}}',
            outputKey: 'ai_response'
          }
        },
        {
          id: 'whatsapp_send',
          type: 'whatsapp_send',
          position: { x: 740, y: 150 },
          data: {
            label: 'Send WhatsApp Message',
            phone: '{{wa_id}}',
            body: '{{ai_response}}'
          }
        }
      ];

      const defaultEdges = [
        {
          id: 'e-trigger-ai',
          source: 'trigger',
          target: 'ai_llm',
          animated: true,
          style: { stroke: '#a78bfa', strokeWidth: 2 }
        },
        {
          id: 'e-ai-send',
          source: 'ai_llm',
          target: 'whatsapp_send',
          animated: true,
          style: { stroke: '#3b82f6', strokeWidth: 2 }
        }
      ];

      return res.json({
        userId,
        isActive: false,
        nodes: defaultNodes,
        edges: defaultEdges
      });
    }

    res.json(flow);
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error fetching AI settings: ' + err.message);
    res.status(500).json({ error: 'Server error retrieving AI Settings.' });
  }
};

// Save or Update AI Flow Settings
exports.saveAiSettings = async (req, res) => {
  try {
    const userId = req.userId;
    const { nodes, edges, isActive, flowId } = req.body;

    let flow;
    if (flowId) {
      flow = await AiFlow.findOne({ _id: flowId, userId });
    } else {
      flow = await AiFlow.findOne({ userId, isActive: true });
      if (!flow) {
        flow = await AiFlow.findOne({ userId }).sort({ updatedAt: -1 });
      }
    }

    if (!flow) {
      flow = new AiFlow({ userId });
    }

    const nextActive = typeof isActive === 'boolean' ? isActive : flow.isActive;
    if (nextActive === true && !flow.isActive) {
      const activeChatbot = await Workflow.findOne({ userId, isActive: true, type: { $ne: 'schedule' } });
      if (activeChatbot) {
        return res.status(400).json({ 
          error: "If you want to active this flow, you must be inactive all chatbot workflows." 
        });
      }
    }

    flow.nodes = nodes || [];
    flow.edges = edges || [];
    flow.isActive = nextActive;

    await flow.save();
    res.json({ success: true, flow });
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error saving AI settings: ' + err.message);
    res.status(500).json({ error: 'Server error saving AI Settings.' });
  }
};

// Execute AI test run (OpenAI / Gemini) from the builder UI
exports.executeAiNode = async (req, res) => {
  try {
    const { provider, model, apiKey, systemPrompt: rawSystemPrompt, userPrompt, googleSheetsNode } = req.body;

    if (!apiKey) {
      return res.status(400).json({ error: 'API key is required for testing.' });
    }
    if (!userPrompt) {
      return res.status(400).json({ error: 'User prompt is required for testing.' });
    }

    const aiFlowEngine = require('../services/aiFlowEngine');
    let systemPrompt = rawSystemPrompt || "";

    const toolEdges = (edges || []).filter(e => e.target === node.id && e.targetHandle === 'tool');
    const toolNodes = toolEdges.map(e => (nodes || []).find(n => n.id === e.source)).filter(Boolean);
    const mongoDbNode = toolNodes.find(n => n.type === 'mongodb_atlas') || (nodes || []).find(n => n.type === 'mongodb_atlas');

    if (mongoDbNode && mongoDbNode.data?.mongoDbAtlas?.collection) {
      const mongoData = mongoDbNode.data.mongoDbAtlas;
      const operation = mongoData.operation || 'read';
      const collection = mongoData.collection;
      const description = mongoData.description || `Collection '${collection}' in MongoDB Atlas.`;
      const aiFields = mongoData.aiFields || {};

      const canRead = operation === 'read' || operation === 'both';
      const canWrite = operation === 'write' || operation === 'both';

      if (canRead) {
        hasTools = true;
        const toolDesc = `Searches and retrieves documents from MongoDB Atlas collection (${description}). Call this tool whenever the customer asks for information, records, catalog items, or details stored in MongoDB.`;
        const paramDesc = `Search query, keyword, or filter term to query MongoDB Atlas documents.`;

        openAiTools.push({
          type: "function",
          function: {
            name: "read_from_mongodb_atlas",
            description: toolDesc,
            parameters: {
              type: "object",
              properties: {
                searchQuery: { type: "string", description: paramDesc }
              },
              required: ["searchQuery"]
            }
          }
        });

        geminiTools.push({
          functionDeclarations: [
            {
              name: "read_from_mongodb_atlas",
              description: toolDesc,
              parameters: {
                type: "OBJECT",
                properties: {
                  searchQuery: { type: "STRING", description: paramDesc }
                },
                required: ["searchQuery"]
              }
            }
          ]
        });

        systemPrompt += `\n[Knowledge Source: Connected to MongoDB Atlas collection '${collection}'. When the customer asks about catalog items, records, documents, or data stored in MongoDB, you MUST invoke 'read_from_mongodb_atlas' to retrieve context before answering.]`;
      }

      if (canWrite) {
        hasTools = true;
        const properties = {};
        const required = [];

        Object.entries(aiFields).forEach(([field, desc]) => {
          properties[field] = {
            type: "string",
            description: desc || `Extract ${field} from conversation`
          };
          required.push(field);
        });

        if (Object.keys(properties).length === 0) {
          properties['name'] = { type: 'string', description: 'Customer name' };
          properties['phone'] = { type: 'string', description: 'Customer phone' };
          properties['notes'] = { type: 'string', description: 'Customer inquiry/notes' };
        }

        openAiTools.push({
          type: "function",
          function: {
            name: "write_to_mongodb_atlas",
            description: "Saves/inserts extracted customer details into MongoDB Atlas collection.",
            parameters: {
              type: "object",
              properties,
              required: required.length > 0 ? required : undefined
            }
          }
        });

        const geminiWriteDecl = {
          name: "write_to_mongodb_atlas",
          description: "Saves/inserts extracted customer details into MongoDB Atlas collection.",
          parameters: {
            type: "OBJECT",
            properties: Object.entries(properties).reduce((acc, [k, v]) => {
              acc[k] = { type: "STRING", description: v.description };
              return acc;
            }, {}),
            required: required.length > 0 ? required : undefined
          }
        };

        if (geminiTools.length > 0) {
          geminiTools[0].functionDeclarations.push(geminiWriteDecl);
        } else {
          geminiTools.push({
            functionDeclarations: [geminiWriteDecl]
          });
        }
      }
    }

    if (googleSheetsNode && googleSheetsNode.data?.googleSheets?.spreadsheetId) {
      const gsData = googleSheetsNode.data.googleSheets;
      const operation = gsData.operation || 'both';
      const sheetDescription = gsData.description || "Contains product catalog, pricing, stock, services, and inventory details.";
      const aiFields = gsData.aiFields || {};

      const canRead = operation === 'read' || operation === 'both';
      const canWrite = operation === 'write' || operation === 'both';

      if (canRead) {
        hasTools = true;
        const toolDesc = `Searches and reads live data from the connected Google Sheet (${sheetDescription}). Call this tool whenever the customer asks about products, models, prices, items, variants, stock, specifications, availability, or any sheet data.`;
        const paramDesc = `Keyword, brand, model, or term to search in the spreadsheet (e.g. 'Apple', 'iPhone 16', 'Vivo', 'Realme', 'price', 'all').`;

        openAiTools.push({
          type: "function",
          function: {
            name: "read_from_google_sheets",
            description: toolDesc,
            parameters: {
              type: "object",
              properties: {
                searchQuery: {
                  type: "string",
                  description: paramDesc
                }
              },
              required: ["searchQuery"]
            }
          }
        });

        geminiTools.push({
          functionDeclarations: [
            {
              name: "read_from_google_sheets",
              description: toolDesc,
              parameters: {
                type: "OBJECT",
                properties: {
                  searchQuery: {
                    type: "STRING",
                    description: paramDesc
                  }
                },
                required: ["searchQuery"]
              }
            }
          ]
        });

        systemPrompt += `\n[Knowledge Source: You are connected to a live Google Sheet containing: "${sheetDescription}". When the customer asks about products, models, pricing, availability, specifications, or catalog information, you MUST invoke 'read_from_google_sheets' with their search term to fetch accurate, real-time data before answering.]`;
      }

      if (canWrite) {
        hasTools = true;
        const properties = {};
        const required = [];

        Object.entries(aiFields).forEach(([field, desc]) => {
          properties[field] = {
            type: "string",
            description: desc || `Extract ${field} from the conversation`
          };
          required.push(field);
        });

        openAiTools.push({
          type: "function",
          function: {
            name: "write_to_google_sheets",
            description: "Saves/writes the extracted customer details (such as name, phone, date, time, concern, etc.) to the Google Sheet.",
            parameters: {
              type: "object",
              properties,
              required
            }
          }
        });

        const geminiWriteDecl = {
          name: "write_to_google_sheets",
          description: "Saves/writes the extracted customer details (such as name, phone, date, time, concern, etc.) to the Google Sheet.",
          parameters: {
            type: "OBJECT",
            properties: Object.entries(properties).reduce((acc, [k, v]) => {
              acc[k] = {
                type: "STRING",
                description: v.description
              };
              return acc;
            }, {}),
            required
          }
        };

        if (geminiTools.length > 0) {
          geminiTools[0].functionDeclarations.push(geminiWriteDecl);
        } else {
          geminiTools.push({
            functionDeclarations: [geminiWriteDecl]
          });
        }
      }
    }

    let responseText = '';

    if (provider === 'openai') {
      const url = 'https://api.openai.com/v1/chat/completions';
      const messages = [];
      if (systemPrompt) {
        messages.push({ role: 'system', content: systemPrompt });
      }
      messages.push({ role: 'user', content: userPrompt });

      const payload = {
        model: model || 'gpt-4o-mini',
        messages
      };
      if (hasTools && openAiTools.length > 0) {
        payload.tools = openAiTools;
      }

      const response = await axios.post(url, payload, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        timeout: 25000
      });

      const message = response.data?.choices?.[0]?.message;
      responseText = message?.content || '';

      if (message?.tool_calls && message.tool_calls.length > 0) {
        const secondMessages = [...messages, message];

        for (const toolCall of message.tool_calls) {
          const toolName = toolCall.function.name;
          const rawArgs = toolCall.function.arguments || "{}";
          let parsedArgs = {};
          try {
            parsedArgs = JSON.parse(rawArgs);
          } catch (_) {}

          if (toolName === 'read_from_google_sheets') {
            const readRes = await aiFlowEngine.executeGoogleSheetsRead(googleSheetsNode, parsedArgs, req.userId);
            secondMessages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              name: "read_from_google_sheets",
              content: JSON.stringify(readRes)
            });
          } else if (toolName === 'write_to_google_sheets') {
            const writeRes = await aiFlowEngine.executeGoogleSheetsWrite(googleSheetsNode, parsedArgs, {}, req.userId);
            secondMessages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              name: "write_to_google_sheets",
              content: JSON.stringify(writeRes)
            });
          } else if (toolName === 'read_from_mongodb_atlas') {
            const readRes = await aiFlowEngine.executeMongoDbAtlasRead(mongoDbNode, parsedArgs, req.userId);
            secondMessages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              name: "read_from_mongodb_atlas",
              content: JSON.stringify(readRes)
            });
          } else if (toolName === 'write_to_mongodb_atlas') {
            const writeRes = await aiFlowEngine.executeMongoDbAtlasWrite(mongoDbNode, parsedArgs, {}, req.userId);
            secondMessages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              name: "write_to_mongodb_atlas",
              content: JSON.stringify(writeRes)
            });
          }
        }

        const secondRes = await axios.post(url, {
          model: model || 'gpt-4o-mini',
          messages: secondMessages
        }, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          timeout: 25000
        });

        responseText = secondRes.data?.choices?.[0]?.message?.content || '';
      }
    } else if (provider === 'gemini') {
      const selectedModel = model || 'gemini-1.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${apiKey}`;

      const contents = [
        {
          role: 'user',
          parts: [{ text: userPrompt }]
        }
      ];

      const payload = {
        contents
      };

      if (systemPrompt) {
        payload.systemInstruction = {
          parts: [{ text: systemPrompt }]
        };
      }

      if (hasTools && geminiTools.length > 0) {
        payload.tools = geminiTools;
      }

      const response = await axios.post(url, payload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 25000
      });

      const candidate = response.data?.candidates?.[0];
      const content = candidate?.content;
      const part = content?.parts?.[0];
      responseText = part?.text || '';

      if (part?.functionCall) {
        const functionCall = part.functionCall;
        const functionName = functionCall.name;
        const args = functionCall.args || {};

        let toolResult = null;
        if (functionName === 'read_from_google_sheets') {
          toolResult = await aiFlowEngine.executeGoogleSheetsRead(googleSheetsNode, args, req.userId);
        } else if (functionName === 'write_to_google_sheets') {
          toolResult = await aiFlowEngine.executeGoogleSheetsWrite(googleSheetsNode, args, {}, req.userId);
        } else if (functionName === 'read_from_mongodb_atlas') {
          toolResult = await aiFlowEngine.executeMongoDbAtlasRead(mongoDbNode, args, req.userId);
        } else if (functionName === 'write_to_mongodb_atlas') {
          toolResult = await aiFlowEngine.executeMongoDbAtlasWrite(mongoDbNode, args, {}, req.userId);
        }

        if (toolResult) {
          const secondContents = [
            ...contents,
            content,
            {
              role: "user",
              parts: [{
                functionResponse: {
                  name: functionName,
                  response: toolResult
                }
              }]
            }
          ];

          const secondPayload = {
            contents: secondContents,
            tools: geminiTools
          };
          if (systemPrompt) {
            secondPayload.systemInstruction = {
              parts: [{ text: systemPrompt }]
            };
          }

          const secondRes = await axios.post(url, secondPayload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 25000
          });

          responseText = secondRes.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        }
      }
    } else {
      return res.status(400).json({ error: 'Unsupported AI provider.' });
    }

    res.json({ output: responseText });
  } catch (err) {
    const errorDetails = err.response?.data?.error?.message || err.message;
    logger.error('[AI CONTROLLER EXECUTE ERROR] ' + errorDetails);
    res.status(500).json({ error: `AI execution failed: ${errorDetails}` });
  }
};

// Retrieve AI Execution History
exports.getAiHistory = async (req, res) => {
  try {
    const userId = req.userId;
    const logs = await AiExecutionLog.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json(logs);
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error fetching AI history: ' + err.message);
    res.status(500).json({ error: 'Server error retrieving AI execution history.' });
  }
};

// Test WhatsApp Send Node execution from visual editor properties panel
exports.testSendNode = async (req, res) => {
  try {
    const userId = req.userId;
    const { phone, body } = req.body;

    if (!phone) {
      return res.status(400).json({ error: 'Recipient phone number is required.' });
    }
    if (!body) {
      return res.status(400).json({ error: 'Message body text is required.' });
    }

    const { Setting } = require('../models');
    const setting = await Setting.findOne({ userId });
    if (!setting || !setting.phoneNumberId || !setting.accessToken) {
      return res.status(400).json({ error: 'WhatsApp CRM credentials are not configured. Please set them in Meta Settings.' });
    }

    const GRAPH_API_VERSION = "v25.0";
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${setting.phoneNumberId}/messages`;
    
    const payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "text",
      text: { body: body, preview_url: false }
    };

    const response = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${setting.accessToken}`,
        'Content-Type': 'application/json'
      },
      timeout: 15000
    });

    res.json({ success: true, metaResponse: response.data });
  } catch (err) {
    const errorDetails = err.response?.data?.error?.message || err.message;
    logger.error('[AI CONTROLLER TEST SEND ERROR] ' + errorDetails);
    res.status(500).json({ error: `WhatsApp Meta API Send failed: ${errorDetails}` });
  }
};

// Retrieve list of all AI flow agents for user
exports.getFlowsList = async (req, res) => {
  try {
    const userId = req.userId;
    let flows = await AiFlow.find({ userId }).sort({ updatedAt: -1 });

    // If no flows exist yet, seed a default agent
    if (flows.length === 0) {
      const defaultFlow = new AiFlow({
        userId,
        name: "Default Agent",
        isActive: false,
        nodes: [
          {
            id: 'trigger',
            type: 'whatsapp_trigger',
            position: { x: 100, y: 150 },
            data: {
              label: 'WhatsApp Trigger',
              description: 'Triggers on incoming messages'
            }
          },
          {
            id: 'ai_llm',
            type: 'ai_llm',
            position: { x: 420, y: 150 },
            data: {
              label: 'AI / LLM Node',
              provider: 'gemini',
              model: 'gemini-1.5-flash',
              apiKey: '',
              systemPrompt: 'You are a helpful assistant. Keep your answers short.',
              userPrompt: '{{message}}',
              outputKey: 'ai_response'
            }
          },
          {
            id: 'whatsapp_send',
            type: 'whatsapp_send',
            position: { x: 740, y: 150 },
            data: {
              label: 'Send WhatsApp Message',
              phone: '{{wa_id}}',
              body: '{{ai_response}}'
            }
          }
        ],
        edges: [
          {
            id: 'e-trigger-ai',
            source: 'trigger',
            target: 'ai_llm',
            animated: true,
            style: { stroke: '#a78bfa', strokeWidth: 2 }
          },
          {
            id: 'e-ai-send',
            source: 'ai_llm',
            target: 'whatsapp_send',
            animated: true,
            style: { stroke: '#3b82f6', strokeWidth: 2 }
          }
        ]
      });
      await defaultFlow.save();
      flows = [defaultFlow];
    }

    res.json(flows);
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error fetching flows list: ' + err.message);
    res.status(500).json({ error: 'Server error retrieving AI flows list.' });
  }
};

// Create a new AI flow agent
exports.createFlow = async (req, res) => {
  try {
    const userId = req.userId;
    const { name } = req.body;

    const newFlow = new AiFlow({
      userId,
      name: name || `Agent #${Date.now().toString().slice(-4)}`,
      isActive: false,
      nodes: [],
      edges: []
    });

    await newFlow.save();
    res.json(newFlow);
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error creating new flow: ' + err.message);
    res.status(500).json({ error: 'Server error creating new AI Flow.' });
  }
};

// Retrieve details for a specific AI flow agent
exports.getFlowDetails = async (req, res) => {
  try {
    const userId = req.userId;
    const flowId = req.params.id;

    const flow = await AiFlow.findOne({ _id: flowId, userId });
    if (!flow) {
      return res.status(404).json({ error: 'AI Flow Agent not found.' });
    }

    res.json(flow);
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error fetching flow details: ' + err.message);
    res.status(500).json({ error: 'Server error retrieving AI Flow details.' });
  }
};

// Update a specific AI flow agent (nodes, edges, name, isActive)
exports.updateFlow = async (req, res) => {
  try {
    const userId = req.userId;
    const flowId = req.params.id;
    const { nodes, edges, name, isActive } = req.body;

    const flow = await AiFlow.findOne({ _id: flowId, userId });
    if (!flow) {
      return res.status(404).json({ error: 'AI Flow Agent not found.' });
    }

    if (name !== undefined) flow.name = name;
    if (nodes !== undefined) {
      flow.nodes = nodes;
      flow.markModified('nodes');
    }
    if (edges !== undefined) {
      flow.edges = edges;
      flow.markModified('edges');
    }
    if (isActive !== undefined) {
      if (isActive === true && !flow.isActive) {
        const activeChatbot = await Workflow.findOne({ userId, isActive: true, type: { $ne: 'schedule' } });
        if (activeChatbot) {
          return res.status(400).json({ 
            error: "If you want to activate this flow, you must deactivate all chatbot workflows first." 
          });
        }
      }
      flow.isActive = isActive;
      // Force all other flows to be inactive if activating this one
      if (isActive) {
        await AiFlow.updateMany({ userId, _id: { $ne: flowId } }, { isActive: false });
      }
    }

    await flow.save();
    res.json(flow);
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error updating flow: ' + (err.stack || err.message));
    res.status(500).json({ error: 'Server error updating AI Flow Agent: ' + err.message });
  }
};

// Delete a specific AI flow agent
exports.deleteFlow = async (req, res) => {
  try {
    const userId = req.userId;
    const flowId = req.params.id;

    const result = await AiFlow.deleteOne({ _id: flowId, userId });
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'AI Flow Agent not found.' });
    }

    res.json({ success: true });
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error deleting flow: ' + err.message);
    res.status(500).json({ error: 'Server error deleting AI Flow Agent.' });
  }
};

// Toggle active status for an AI flow agent
exports.toggleFlowActive = async (req, res) => {
  try {
    const userId = req.userId;
    const flowId = req.params.id;
    const { isActive } = req.body;

    const flow = await AiFlow.findOne({ _id: flowId, userId });
    if (!flow) {
      return res.status(404).json({ error: 'AI Flow Agent not found.' });
    }

    const nextActive = typeof isActive === 'boolean' ? isActive : !flow.isActive;
    if (nextActive === true && !flow.isActive) {
      const activeChatbot = await Workflow.findOne({ userId, isActive: true, type: { $ne: 'schedule' } });
      if (activeChatbot) {
        return res.status(400).json({ 
          error: "If you want to active this flow, you must be inactive all chatbot workflows." 
        });
      }
    }

    flow.isActive = nextActive;
    if (flow.isActive) {
      // Toggle all other user's flows off
      await AiFlow.updateMany({ userId, _id: { $ne: flowId } }, { isActive: false });
    }

    await flow.save();
    res.json({ success: true, isActive: flow.isActive });
  } catch (err) {
    logger.error('[AI CONTROLLER ERROR] Error toggling flow status: ' + err.message);
    res.status(500).json({ error: 'Server error toggling active status.' });
  }
};
