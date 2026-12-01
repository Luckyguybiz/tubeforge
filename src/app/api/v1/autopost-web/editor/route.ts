import { NextResponse } from 'next/server';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { editorInput, enqueueEditorClip, latestEditorClip } from '@/lib/autopost/editor-clip';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { AutopostError } from '@/lib/autopost/service';

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, editorInput);
  if (!body.ok) return body.response;
  try {
    const result = await enqueueEditorClip(user.userId, body.data);
    return ok({ post: result.post }, result.created ? 201 : 200);
  } catch (error) {
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message, error.extra);
    throw error;
  }
}

export async function GET(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const id = new URL(req.url).searchParams.get('projectId');
  if (!id || id.length > 100) return fail(400, 'invalid_project', 'Choose a project');
  return ok({ post: await latestEditorClip(user.userId, id) });
}
