import { bearer, createApp, registerOrg } from './helpers';

describe('Project planning: subtasks, dependencies, milestones, timers (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  it('enforces order between tasks, milestone completion and one level of subtasks', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const post = async (url: string, body: any = {}, code = 201) => (await http().post(url).set(t).send(body).expect(code)).body;
    const patch = async (url: string, body: any, code = 200) => (await http().patch(url).set(t).send(body).expect(code)).body;
    const p = await post('/projects', { name: 'Launch' });
    const m = await post(`/projects/${p.id}/milestones`, { name: 'Beta', dueDate: '2030-01-10' });
    const design = await post(`/projects/${p.id}/tasks`, { title: 'Design', milestoneId: m.id, startDate: '2030-01-01', dueDate: '2030-01-03' });
    const build = await post(`/projects/${p.id}/tasks`, { title: 'Build', milestoneId: m.id });
    await post(`/projects/${p.id}/tasks`, { title: 'Bad dates', startDate: '2030-01-05', dueDate: '2030-01-01' }, 400);
    await post(`/projects/tasks/${build.id}/dependencies`, { dependsOnId: design.id });
    await post(`/projects/tasks/${design.id}/dependencies`, { dependsOnId: build.id }, 400); // loop
    await post(`/projects/tasks/${design.id}/dependencies`, { dependsOnId: design.id }, 400);
    await patch(`/projects/tasks/${build.id}`, { status: 'IN_PROGRESS' }, 409);
    const sub = await post(`/projects/${p.id}/tasks`, { title: 'Wireframe', parentId: design.id });
    await post(`/projects/${p.id}/tasks`, { title: 'Too deep', parentId: sub.id }, 400);
    await patch(`/projects/tasks/${design.id}`, { status: 'DONE' }, 409); // open subtask
    await http().delete(`/projects/tasks/${design.id}`).set(t).expect(409);
    await patch(`/projects/milestones/${m.id}`, { status: 'COMPLETED' }, 409);
    await patch(`/projects/tasks/${sub.id}`, { status: 'DONE' });
    await patch(`/projects/tasks/${design.id}`, { status: 'DONE' });
    await patch(`/projects/tasks/${build.id}`, { status: 'DONE' });
    await patch(`/projects/milestones/${m.id}`, { status: 'COMPLETED' });
    const list = (await http().get(`/projects/${p.id}/milestones`).set(t).expect(200)).body.items;
    expect([list[0].totalTasks, list[0].doneTasks]).toEqual([2, 2]);
    expect((await http().get(`/projects/tasks/${build.id}`).set(t).expect(200)).body.dependsOn[0].title).toBe('Design');

    const b = await registerOrg(http); const other = bearer(b.accessToken);
    await http().get(`/projects/${p.id}/milestones`).set(other).expect(404);
    await http().patch(`/projects/milestones/${m.id}`).set(other).send({ name: 'x' }).expect(404);
    await http().post(`/projects/tasks/${build.id}/dependencies`).set(other).send({ dependsOnId: design.id }).expect(404);
  });

  it('one timer at a time; stopping it records a time entry', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const p = (await http().post('/projects').set(t).send({ name: 'Timed' }).expect(201)).body;
    expect((await http().get('/projects/timer').set(t).expect(200)).body.timer).toBeNull();
    await http().post('/projects/timer/stop').set(t).expect(404);
    await http().post('/projects/timer/start').set(t).send({ projectId: p.id, note: 'deep work' }).expect(201);
    await http().post('/projects/timer/start').set(t).send({ projectId: p.id }).expect(409);
    await ctx.prisma.projTimer.updateMany({ where: { organizationId: a.organizationId }, data: { startedAt: new Date(Date.now() - 45 * 60000) } });
    const entry = (await http().post('/projects/timer/stop').set(t).expect(201)).body;
    expect([entry.minutes, entry.note, entry.status]).toEqual([45, 'deep work', 'OPEN']);
    expect((await http().get('/projects/timer').set(t).expect(200)).body.timer).toBeNull();
  });
});
