import request from 'supertest';
import { createApp } from '../app';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { Types } from 'mongoose';
import { signToken } from '../middleware/auth';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { Activity } from '../models/Activity';
import { Notification } from '../models/Notification';
import { codeExpiry, hashCode } from '../utils/verificationCode';

const app = createApp();

async function makeUser(email: string, role: 'admin' | 'manager' | 'member', name = 'User', workspaceId?: string) {
  const userId = new Types.ObjectId();
  const workspace = workspaceId
    ? null
    : await Workspace.create({ name: `${name} Company`, owner: userId });
  const user = await User.create({
    _id: userId,
    name,
    email,
    workspaceId: workspaceId ?? String(workspace!._id),
    password: 'hashed-password-placeholder',
    role,
    isVerified: true,
  });
  const token = signToken(user);
  return { user, token, auth: `Bearer ${token}` };
}

describe('RBAC + project/task authorization', () => {
  it('blocks unauthenticated access to protected APIs', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
  });

  it('only admin and manager can create projects', async () => {
    const member = await makeUser('m@x.com', 'member');
    const res = await request(app).post('/api/projects').set('Authorization', member.auth).send({ name: 'Nope' });
    expect(res.status).toBe(403);

    const manager = await makeUser('mg@x.com', 'manager');
    const ok = await request(app).post('/api/projects').set('Authorization', manager.auth).send({ name: 'Yes Project' });
    expect(ok.status).toBe(201);
  });

  it('hides projects from non-members and blocks detail access', async () => {
    const manager = await makeUser('mg@x.com', 'manager');
    const outsider = await makeUser('out@x.com', 'member');
    const creator = await request(app).post('/api/projects').set('Authorization', manager.auth).send({ name: 'Private' });
    const projectId = creator.body.data._id;

    const list = await request(app).get('/api/projects').set('Authorization', outsider.auth);
    expect(list.body.data).toHaveLength(0);

    const detail = await request(app).get(`/api/projects/${projectId}`).set('Authorization', outsider.auth);
    expect(detail.status).toBe(404);
  });

  it('isolates companies: admins, users, projects and tasks cannot cross workspaces', async () => {
    const adminA = await makeUser('owner-a@x.com', 'admin', 'Company A Admin');
    const adminB = await makeUser('owner-b@x.com', 'admin', 'Company B Admin');
    const memberB = await makeUser('member-b@x.com', 'member', 'Company B Member', String(adminB.user.workspaceId));

    const projectA = await request(app).post('/api/projects').set('Authorization', adminA.auth).send({ name: 'A Private Project' });
    const projectB = await request(app).post('/api/projects').set('Authorization', adminB.auth).send({ name: 'B Private Project' });
    expect(projectA.status).toBe(201);
    expect(projectB.status).toBe(201);

    const usersA = await request(app).get('/api/users').set('Authorization', adminA.auth);
    expect(usersA.body.data.map((u: { email: string }) => u.email)).toEqual(['owner-a@x.com']);

    const listA = await request(app).get('/api/projects').set('Authorization', adminA.auth);
    const listB = await request(app).get('/api/projects').set('Authorization', adminB.auth);
    expect(listA.body.data.map((p: { name: string }) => p.name)).toEqual(['A Private Project']);
    expect(listB.body.data.map((p: { name: string }) => p.name)).toEqual(['B Private Project']);

    const leakedProject = await request(app).get(`/api/projects/${projectB.body.data._id}`).set('Authorization', adminA.auth);
    expect(leakedProject.status).toBe(404);

    const foreignMemberProject = await request(app).post('/api/projects').set('Authorization', adminA.auth)
      .send({ name: 'Must reject foreign member', members: [String(memberB.user._id)] });
    expect(foreignMemberProject.status).toBe(400);

    const foreignMember = await request(app)
      .post(`/api/projects/${projectA.body.data._id}/members`)
      .set('Authorization', adminA.auth)
      .send({ userId: String(memberB.user._id) });
    expect(foreignMember.status).toBe(404);

    const taskA = await request(app).post('/api/tasks').set('Authorization', adminA.auth)
      .send({ title: 'A task', project: projectA.body.data._id });
    const taskB = await request(app).post('/api/tasks').set('Authorization', adminB.auth)
      .send({ title: 'B task', project: projectB.body.data._id });
    expect(taskA.status).toBe(201);
    expect(taskB.status).toBe(201);

    const tasksA = await request(app).get('/api/tasks').set('Authorization', adminA.auth);
    expect(tasksA.body.data.map((t: { title: string }) => t.title)).toEqual(['A task']);
    const foreignTask = await request(app).get(`/api/tasks/${taskB.body.data._id}`).set('Authorization', adminA.auth);
    expect(foreignTask.status).toBe(404);

    const dashboardA = await request(app).get('/api/dashboard').set('Authorization', adminA.auth);
    expect(dashboardA.body.data.summary.totalProjects).toBe(1);
    expect(dashboardA.body.data.summary.totalTasks).toBe(1);
    expect(dashboardA.body.data.recentProjects.map((p: { name: string }) => p.name)).toEqual(['A Private Project']);

    const analyticsA = await request(app).get('/api/analytics/overview').set('Authorization', adminA.auth);
    expect(analyticsA.body.data.projects.total).toBe(1);
    expect(analyticsA.body.data.tasks.total).toBe(1);
    expect(analyticsA.body.data.perProject.map((p: { name: string }) => p.name)).toEqual(['A Private Project']);

    const activityA = await request(app).get('/api/dashboard/activity').set('Authorization', adminA.auth);
    expect(activityA.body.data.every((activity: { workspaceId: Types.ObjectId }) => String(activity.workspaceId) === String(adminA.user.workspaceId))).toBe(true);

    await Notification.create({
      workspaceId: adminB.user.workspaceId, user: adminB.user._id, type: 'task_assigned',
      title: 'Company B only', message: 'Private to Company B', project: projectB.body.data._id, task: taskB.body.data._id,
    });
    const notificationsA = await request(app).get('/api/notifications').set('Authorization', adminA.auth);
    const notificationsB = await request(app).get('/api/notifications').set('Authorization', adminB.auth);
    expect(notificationsA.body.data.notifications).toHaveLength(0);
    expect(notificationsB.body.data.notifications.map((n: { title: string }) => n.title)).toEqual(['Company B only']);
  });

  it('company admins invite colleagues locally; invitees can set a password and verify access', async () => {
    const adminA = await makeUser('invite-admin-a@x.com', 'admin', 'Admin A');
    const adminB = await makeUser('invite-admin-b@x.com', 'admin', 'Admin B');
    const invite = await request(app).post('/api/users/invite').set('Authorization', adminA.auth).send({
      name: 'New Colleague', email: 'new-colleague@x.com', role: 'member', title: 'Designer',
    });
    expect(invite.status).toBe(201);
    const invitedUser = await User.findOne({ email: 'new-colleague@x.com' });
    expect(String(invitedUser?.workspaceId)).toBe(String(adminA.user.workspaceId));
    expect(invitedUser?.isVerified).toBe(false);

    const promoted = await request(app).patch(`/api/users/${String(invitedUser?._id)}/role`)
      .set('Authorization', adminA.auth).send({ role: 'manager' });
    expect(promoted.status).toBe(200);
    expect(promoted.body.data.role).toBe('manager');
    expect(promoted.body.data).not.toHaveProperty('verificationCode');
    expect(promoted.body.data).not.toHaveProperty('resetPasswordCode');

    const visibleToB = await request(app).get('/api/users').set('Authorization', adminB.auth);
    expect(visibleToB.body.data.map((u: { email: string }) => u.email)).not.toContain('new-colleague@x.com');

    const forgot = await request(app).post('/api/auth/forgot-password').send({ email: 'new-colleague@x.com' });
    expect(forgot.status).toBe(200);
    await User.updateOne(
      { email: 'new-colleague@x.com' },
      { resetPasswordCode: hashCode('654321'), resetPasswordExpiry: codeExpiry() }
    );
    const reset = await request(app).post('/api/auth/reset-password').send({
      email: 'new-colleague@x.com', code: '654321', password: 'NewPassword123',
    });
    expect(reset.status).toBe(200);
    expect((await User.findOne({ email: 'new-colleague@x.com' }))?.isVerified).toBe(true);

    const login = await request(app).post('/api/auth/login').send({ email: 'new-colleague@x.com', password: 'NewPassword123' });
    expect(login.status).toBe(200);
    expect(String(login.body.data.user.workspaceId)).toBe(String(adminA.user.workspaceId));
  });

  it('removing a company member transfers owned projects and unassigns their tasks', async () => {
    const admin = await makeUser('delete-admin@x.com', 'admin', 'Workspace Admin');
    const manager = await makeUser('delete-manager@x.com', 'manager', 'Project Owner', String(admin.user.workspaceId));
    const projectResponse = await request(app).post('/api/projects').set('Authorization', manager.auth)
      .send({ name: 'Keep this project' });
    const projectId = projectResponse.body.data._id;
    const taskResponse = await request(app).post('/api/tasks').set('Authorization', manager.auth)
      .send({ title: 'Unassign on removal', project: projectId, assignee: String(manager.user._id) });
    expect(taskResponse.status).toBe(201);

    const deleted = await request(app).delete(`/api/users/${String(manager.user._id)}`).set('Authorization', admin.auth);
    expect(deleted.status).toBe(200);
    const project = await Project.findById(projectId);
    const task = await Task.findById(taskResponse.body.data._id);
    expect(String(project?.owner)).toBe(String(admin.user._id));
    expect(project?.members.map(String)).not.toContain(String(manager.user._id));
    expect(task?.assignee).toBeNull();
    expect(await User.exists({ _id: manager.user._id })).toBeFalsy();
  });

  it('members can only update the status of their own assigned tasks', async () => {
    const manager = await makeUser('mg@x.com', 'manager');
    const member = await makeUser('mem@x.com', 'member', 'Member', String(manager.user.workspaceId));
    const other = await makeUser('oth@x.com', 'member', 'Other', String(manager.user.workspaceId));

    const p = await request(app).post('/api/projects').set('Authorization', manager.auth).send({ name: 'Member Task Project', members: [String(member.user._id), String(other.user._id)] });
    const projectId = p.body.data._id;

    const t = await request(app)
      .post('/api/tasks')
      .set('Authorization', manager.auth)
      .send({ title: 'Assigned task', project: projectId, assignee: String(member.user._id) });
    expect(t.status).toBe(201);
    const taskId = t.body.data._id;

    // Assignee can move status
    const moved = await request(app).patch(`/api/tasks/${taskId}`).set('Authorization', member.auth).send({ status: 'in_progress' });
    expect(moved.status).toBe(200);
    expect(moved.body.data.status).toBe('in_progress');

    // Assignee cannot rename the task
    const rename = await request(app).patch(`/api/tasks/${taskId}`).set('Authorization', member.auth).send({ title: 'Hacked' });
    expect(rename.status).toBe(403);

    // Non-assignee member cannot change status
    const otherMove = await request(app).patch(`/api/tasks/${taskId}`).set('Authorization', other.auth).send({ status: 'completed' });
    expect(otherMove.status).toBe(403);

    // Member cannot delete
    const del = await request(app).delete(`/api/tasks/${taskId}`).set('Authorization', member.auth);
    expect(del.status).toBe(403);

    // Status changes are recorded in activity
    const acts = await Activity.find({ entityId: taskId, action: 'task.status_changed' });
    expect(acts.length).toBeGreaterThanOrEqual(1);
  });

  it('records project creation activity', async () => {
    const manager = await makeUser('mg@x.com', 'manager');
    await request(app).post('/api/projects').set('Authorization', manager.auth).send({ name: 'Activity Test' });
    const acts = await Activity.find({ action: 'project.created' });
    expect(acts).toHaveLength(1);
  });

  it('admin can see all projects; deleting a project removes its tasks', async () => {
    const manager = await makeUser('mg@x.com', 'manager');
    const admin = await makeUser('ad@x.com', 'admin', 'Company Admin', String(manager.user.workspaceId));

    const p = await request(app).post('/api/projects').set('Authorization', manager.auth).send({ name: 'To Delete' });
    const projectId = p.body.data._id;
    await request(app).post('/api/tasks').set('Authorization', manager.auth).send({ title: 'Task A', project: projectId });

    const adminList = await request(app).get('/api/projects').set('Authorization', admin.auth);
    expect(adminList.body.data.length).toBe(1);

    const del = await request(app).delete(`/api/projects/${projectId}`).set('Authorization', manager.auth);
    expect(del.status).toBe(200);
    expect(await Task.countDocuments({ project: projectId })).toBe(0);
    expect(await Project.countDocuments({ _id: projectId })).toBe(0);
  });

  it('dashboard and analytics return real aggregated shape', async () => {
    const manager = await makeUser('mg@x.com', 'manager');
    const p = await request(app).post('/api/projects').set('Authorization', manager.auth).send({ name: 'Stats', status: 'active' });
    await request(app).post('/api/tasks').set('Authorization', manager.auth).send({ title: 'T1', project: p.body.data._id, status: 'completed' });
    await request(app).post('/api/tasks').set('Authorization', manager.auth).send({ title: 'T2', project: p.body.data._id });

    const dash = await request(app).get('/api/dashboard').set('Authorization', manager.auth);
    expect(dash.status).toBe(200);
    expect(dash.body.data.summary.totalProjects).toBe(1);
    expect(dash.body.data.summary.totalTasks).toBe(2);
    expect(dash.body.data.summary.completedTasks).toBe(1);

    const an = await request(app).get('/api/analytics/overview').set('Authorization', manager.auth);
    expect(an.status).toBe(200);
    expect(an.body.data.tasks.byStatus.todo).toBe(1);
    expect(an.body.data.tasks.byStatus.completed).toBe(1);
    expect(an.body.data.tasks.completionTrend).toHaveLength(30);
  });
});
