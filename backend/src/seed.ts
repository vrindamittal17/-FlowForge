/**
 * FlowForge no longer auto-populates shared demo users/projects.
 *
 * This compatibility command is intentionally non-destructive. It does not read or
 * modify the database. Create a company workspace through the public signup flow,
 * then add real company members from the Team page.
 */
console.log('No demo data is seeded. Create a company workspace through the FlowForge signup page.');
console.log('This command did not connect to or modify any database.');
