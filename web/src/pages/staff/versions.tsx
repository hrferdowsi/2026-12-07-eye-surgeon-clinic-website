// (cr-8-T35) Every earlier version of a note, staff message, patient message or payment (R75,
// BA-68; openapi /staff/notes/{nid}/versions/): author and admin only. Newest first as the server
// sends them; each with its number, its editor and time, the text as it was. A link back to the
// record, or to the conversation.
import type { StaffVersionsVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { messagesDict } from '../../i18n/messages.js'
import { notesDict } from '../../i18n/notes.js'
import { StaffFrame } from './parts.js'
import { useStaff } from './view.js'

export function StaffVersionsPage({ vm }: { vm: StaffVersionsVM }): ReactElement {
  const s = useStaff()
  const w = notesDict(s.lang)
  // (bug cr-11-sit2-accessibility-2-4) A message to a colleague goes back to its conversation.
  const thread = vm.kind === 'staff_message'
  return (
    <StaffFrame chrome={vm.chrome} tab={thread ? 'messages' : 'patients'}>
      <div className="stack">
        <h1>{w.versionsPage.kinds[vm.kind]}</h1>
        {vm.versions.length === 0 ? (
          <p className="soft">{w.versionsPage.none}</p>
        ) : (
          <ol className="entries">
            {vm.versions.map((v) => (
              <li className="entry" key={v.version}>
                <p className="entry__head">
                  <span className="tag">{w.versionsPage.version(s.n(v.version))}</span>
                  <b>
                    <bdi>
                      {v.editor.actingAdmin === null
                        ? v.editor.login.name
                        : w.actingFor(v.editor.actingAdmin.name, v.editor.login.name)}
                    </bdi>
                  </b>
                  <span>{s.when(v.at)}</span>
                </p>
                <p>
                  <bdi dir="auto">{v.text}</bdi>
                </p>
              </li>
            ))}
          </ol>
        )}
        <p>
          <a className="btn btn--line" href={vm.back}>
            {thread ? messagesDict(s.lang).toThread : w.versionsPage.back}
          </a>
        </p>
      </div>
    </StaffFrame>
  )
}
