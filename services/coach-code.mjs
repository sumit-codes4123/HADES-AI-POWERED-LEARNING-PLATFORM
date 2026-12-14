import { parser } from '@lezer/python';

// Parse only: generated code is never executed by the application.
export function pythonSyntaxIssue(reply) {
  for (const match of reply.matchAll(/```(?:python|py)\s*\n([\s\S]*?)```/gi)) {
    let issue='';
    parser.parse(match[1]).iterate({enter(node){if(node.type.isError&&!issue)issue=`Invalid Python syntax near: ${match[1].slice(Math.max(0,node.from-35),node.to+35)}`;}});
    if(issue)return issue;
  }
  return '';
}
