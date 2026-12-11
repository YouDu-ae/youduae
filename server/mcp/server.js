/**
 * The MCP server behind the YouDu plugin in ChatGPT. Tool names, descriptions,
 * schemas and annotations are what ChatGPT reads to decide when to call a tool,
 * and what OpenAI checks in review, so they describe exactly what each tool does.
 */

const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { z } = require('zod');
const tools = require('./tools');

// ChatGPT weighs the first 512 characters most.
const INSTRUCTIONS =
  'YouDu is a marketplace for everyday services in the UAE, mostly Dubai: repairs, cleaning, beauty, tutors, ' +
  'moving, couriers, photo and video, car services, visa and legal help. ' +
  'Customers post a task for free, Russian-speaking specialists reply with their own price offers, ' +
  'and the customer picks one by price, rating and reviews. Map what the user needs to a category ' +
  'with list_categories, then use find_specialists, get_price_estimate or prepare_task. ' +
  'Prices are in AED and come from real offers on YouDu.';

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const named = { id: z.string(), name: z.string() };

const categoryId = z
  .string()
  .describe('Category id from list_categories, for example repairs_main.');

const subcategoryId = z
  .string()
  .optional()
  .describe('Subcategory id from list_categories, when one fits the task.');

/**
 * A tool's result for ChatGPT. Mistakes in the arguments come back as an
 * error the model can read and fix; infrastructure failures are logged and
 * reported without details.
 */
const run = async (name, logLabel, handler) => {
  const startedAt = Date.now();
  try {
    const { ok, ...data } = await handler();
    console.log(`[mcp] ${name} ${logLabel} ${ok ? 'ok' : 'rejected'} in ${Date.now() - startedAt} ms`);
    if (!ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(data) }] };
    }
    return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
  } catch (error) {
    console.error(`[mcp] ${name} ${logLabel} failed in ${Date.now() - startedAt} ms: ${error.message}`);
    return {
      isError: true,
      content: [{ type: 'text', text: 'YouDu is temporarily unavailable. Please try again later.' }],
    };
  }
};

/**
 * @param {Object} [deps] what the tools read and write; tests pass their own
 * @returns {McpServer} a fresh server: the transport is stateless, one per request
 */
const createMcpServer = (deps = tools.defaultDeps) => {
  const server = new McpServer({ name: 'youdu', version: '1.0.0' }, { instructions: INSTRUCTIONS });

  server.registerTool(
    'list_categories',
    {
      title: 'List YouDu service categories',
      description:
        'Use this to map what the user needs, such as AC repair, cleaning or furniture assembly, ' +
        'to the YouDu category and subcategory ids that the other YouDu tools take.',
      outputSchema: {
        categories: z.array(z.object({ ...named, subcategories: z.array(z.object(named)) })),
      },
      annotations: READ_ONLY,
    },
    () => run('list_categories', '', () => tools.listCategories({}, deps))
  );

  server.registerTool(
    'find_specialists',
    {
      title: 'Find specialists on YouDu',
      description:
        'Use this when the user looks for a specialist in the UAE, such as a handyman, cleaner, nail or hair ' +
        'master, tutor, mover or courier. Returns YouDu specialists of a category, or only those who offer a ' +
        'given subcategory, who agreed to be recommended with AI, verified and well-reviewed ones first, with ' +
        'links to their public profiles and to the full catalog. To hire one, the user posts a task on YouDu ' +
        'and specialists reply with offers.',
      inputSchema: {
        category: categoryId,
        subcategory: subcategoryId,
        limit: z
          .number()
          .int()
          .min(1)
          .max(tools.MAX_SPECIALISTS)
          .optional()
          .describe('How many specialists to return, 5 by default.'),
      },
      outputSchema: {
        category: z.object(named),
        subcategory: z.object(named).nullable(),
        total_specialists: z.number().int(),
        note: z.string(),
        specialists: z.array(
          z.object({
            name: z.string(),
            verified: z.boolean(),
            rating: z.number().nullable(),
            reviews: z.number().int(),
            completed_tasks: z.number().int(),
            profile_url: z.string(),
          })
        ),
        category_url: z.string(),
      },
      annotations: READ_ONLY,
    },
    args => run('find_specialists', args.category, () => tools.findSpecialists(args, deps))
  );

  server.registerTool(
    'get_price_estimate',
    {
      title: 'Get typical prices on YouDu',
      description:
        'Use this when the user asks how much a service costs in the UAE, such as a repair, cleaning, a beauty ' +
        'treatment, lessons or a move. Returns the usual ' +
        'range of prices that specialists offered on YouDu for that kind of task over the last 12 months, ' +
        'in AED, or no range when YouDu has too few offers for it.',
      inputSchema: { category: categoryId, subcategory: subcategoryId },
      outputSchema: {
        category: z.object(named),
        subcategory: z.object(named).nullable(),
        currency: z.literal('AED'),
        period_months: z.number().int(),
        available: z.boolean(),
        low: z.number().optional(),
        high: z.number().optional(),
        median: z.number().optional(),
        basis: z.enum(['subcategory', 'category']).optional(),
        based_on: z
          .object({ offers: z.number().int(), tasks: z.number().int(), specialists: z.number().int() })
          .optional(),
        note: z.string(),
      },
      annotations: READ_ONLY,
    },
    args => run('get_price_estimate', args.category, () => tools.getPriceEstimate(args, deps))
  );

  server.registerTool(
    'prepare_task',
    {
      title: 'Prepare a task on YouDu',
      description:
        'Use this when the user wants to get a job done through YouDu. Checks the task and returns a link ' +
        'that opens the YouDu task form already filled in. Nothing is published: the user opens the link, ' +
        'adds the address and photos and publishes the task for free, then specialists send offers. ' +
        'Ask the user for details you do not know instead of inventing them.',
      inputSchema: {
        title: z.string().describe('Short title of the task, 5 to 100 characters, in the user’s language.'),
        description: z
          .string()
          .describe(
            'What has to be done, 20 to 5000 characters: the job, when, access to the place, materials, wishes.'
          ),
        category: categoryId,
        subcategory: subcategoryId,
        budget_aed: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('What the user is ready to pay, in AED. get_price_estimate tells the usual range.'),
        deadline: z
          .enum(['today', 'tomorrow', 'week', 'long-term'])
          .optional()
          .describe('When the job has to be done: today, tomorrow, within a week, or no rush.'),
      },
      outputSchema: {
        url: z.string(),
        expires_in_days: z.number().int(),
        task: z.object({
          title: z.string(),
          category: z.string(),
          subcategory: z.string().nullable(),
          budget_aed: z.number().nullable(),
          deadline: z.string().nullable(),
        }),
        next_steps: z.string(),
      },
      // Saves a private draft for the link; nothing becomes visible to anyone.
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    args => run('prepare_task', args.category, () => tools.prepareTask(args, deps))
  );

  return server;
};

module.exports = { createMcpServer, INSTRUCTIONS };
