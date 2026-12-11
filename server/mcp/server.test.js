jest.mock('../db', () => ({ saveTaskLinkDraft: jest.fn(), TASK_LINK_DRAFT_DAYS: 14 }));
jest.mock('../api-util/sdk', () => ({ getAnonymousSdk: jest.fn() }));

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { createMcpServer, INSTRUCTIONS } = require('./server');

const categories = [
  { id: 'repairs_main', name: 'Ремонт и строительство', subcategories: [{ id: 'hvac', name: 'Кондиционеры' }] },
];

const fakeDeps = (overrides = {}) => ({
  loadCategories: async () => categories,
  getRecommendableExecutors: async () => ({
    data: [
      {
        id: 'a',
        displayName: 'Анна К.',
        isVerified: true,
        reviews: { count: 2, averageRating: 5 },
        completedTasks: 4,
      },
    ],
  }),
  getPriceHint: async () => null,
  saveDraft: jest.fn(async () => {}),
  newToken: () => 'tok_abcdefghijklmnopqrst',
  ...overrides,
});

const connect = async deps => {
  const server = createMcpServer(deps);
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  return client;
};

describe('YouDu MCP server', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('tells ChatGPT what YouDu is within the part it weighs most', async () => {
    const client = await connect(fakeDeps());

    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(512);
  });

  // Wrong annotations are a common reason for OpenAI to reject a plugin.
  it('marks the reading tools read-only and nothing as destructive or open-world', async () => {
    const client = await connect(fakeDeps());
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map(tool => [tool.name, tool]));

    expect(Object.keys(byName).sort()).toEqual([
      'find_specialists',
      'get_price_estimate',
      'list_categories',
      'prepare_task',
    ]);
    ['list_categories', 'find_specialists', 'get_price_estimate'].forEach(name => {
      expect(byName[name].annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    });
    expect(byName.prepare_task.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    tools.forEach(tool => {
      expect(tool.annotations.openWorldHint).toBe(false);
      expect(tool.title).toEqual(expect.any(String));
      expect(tool.outputSchema).toBeDefined();
    });
  });

  it('returns structured results that ChatGPT can also read as text', async () => {
    const client = await connect(fakeDeps());
    const result = await client.callTool({
      name: 'find_specialists',
      arguments: { category: 'repairs_main' },
    });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      total_specialists: 1,
      specialists: [{ name: 'Анна К.', verified: true, rating: 5 }],
    });
    expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
  });

  it('answers a missing price range with a note rather than numbers', async () => {
    const client = await connect(fakeDeps());
    const result = await client.callTool({
      name: 'get_price_estimate',
      arguments: { category: 'repairs_main', subcategory: 'hvac' },
    });

    expect(result.structuredContent).toMatchObject({ available: false, currency: 'AED' });
  });

  it('prepares a task and returns its link', async () => {
    const deps = fakeDeps();
    const client = await connect(deps);
    const result = await client.callTool({
      name: 'prepare_task',
      arguments: {
        title: 'Почистить кондиционер',
        description: 'Две сплит-системы в квартире, капает вода из внутреннего блока.',
        category: 'repairs_main',
        deadline: 'tomorrow',
      },
    });

    expect(result.structuredContent.url).toContain('/l/new?draft=tok_abcdefghijklmnopqrst');
    expect(deps.saveDraft).toHaveBeenCalledTimes(1);
  });

  it('lets the model see what it got wrong', async () => {
    const client = await connect(fakeDeps());
    const result = await client.callTool({
      name: 'find_specialists',
      arguments: { category: 'plumbing' },
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('list_categories');
  });

  it('rejects arguments outside the schema before running the tool', async () => {
    const deps = fakeDeps();
    const client = await connect(deps);
    const result = await client
      .callTool({
        name: 'prepare_task',
        arguments: {
          title: 'Почистить кондиционер',
          description: 'Две сплит-системы в квартире, капает вода из внутреннего блока.',
          category: 'repairs_main',
          deadline: 'someday',
        },
      })
      .catch(error => ({ isError: true, thrown: error.message }));

    expect(result.isError).toBe(true);
    expect(deps.saveDraft).not.toHaveBeenCalled();
  });

  it('hides infrastructure failures behind a short message and logs them', async () => {
    const client = await connect(
      fakeDeps({
        getRecommendableExecutors: async () => {
          throw new Error('Sharetribe is down');
        },
      })
    );
    const result = await client.callTool({
      name: 'find_specialists',
      arguments: { category: 'repairs_main' },
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('YouDu is temporarily unavailable. Please try again later.');
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Sharetribe is down'));
  });
});
