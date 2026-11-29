const tag = 'v1.0.1';
const marker = '[release-gate-test:v1.0.1]';
const notes = `This patch packages deployment-aware Heshware release announcements and verifies their production deployment gate.

- Stable releases are announced only when their tagged commit is included in a successful production deployment.
- Failed deployments, previews, drafts, and prereleases do not qualify.
- Repeated deployment checks do not create duplicate launch announcements.

There are no new end-user application features in this patch. GitHub release publication alone does not confirm production availability; Heshware announces this version only after the matching production deployment succeeds.`;

async function prepare({ github, context, core }) {
  if (context.repo.owner !== 'ahesh001' || context.repo.repo !== 'labor' || context.ref !== 'refs/heads/master'
    || !context.payload.head_commit?.message?.startsWith(marker)) throw new Error('Controlled release test scope mismatch');
  const fs = require('node:fs');
  if (JSON.parse(fs.readFileSync('package.json', 'utf8')).version !== tag.slice(1)) throw new Error('Package version must match release');
  let release;
  try { ({ data: release } = await github.rest.repos.getReleaseByTag({ ...context.repo, tag })); }
  catch (error) {
    if (error.status !== 404) throw error;
    ({ data: release } = await github.rest.repos.createRelease({ ...context.repo, tag_name: tag, target_commitish: context.sha, name: 'LaborTracker v1.0.1 — deployment-verified announcements', body: notes, draft: false, prerelease: false, make_latest: 'false' }));
  }
  const { data: commit } = await github.rest.repos.getCommit({ ...context.repo, ref: `refs/tags/${tag}` });
  if (commit.sha !== context.sha || release.draft || release.prerelease) throw new Error('Existing release does not match the candidate commit');
  await github.rest.actions.createWorkflowDispatch({ ...context.repo, workflow_id: 'heshware-project-blog.yml', ref: 'master' });
  core.setOutput('release_id', String(release.id));
  core.info(`Controlled release: ${release.html_url}; candidate: ${context.sha}`);
}

async function promote({ github, context, core }) {
  const { data: release } = await github.rest.repos.getReleaseByTag({ ...context.repo, tag });
  const { data: commit } = await github.rest.repos.getCommit({ ...context.repo, ref: `refs/tags/${tag}` });
  if (commit.sha !== context.sha) throw new Error('Release commit changed during deployment');
  await github.rest.repos.updateRelease({ ...context.repo, release_id: release.id, make_latest: 'true' });
  core.info(`Production deployment finished; promoted ${release.html_url}`);
}
module.exports = { prepare, promote };

