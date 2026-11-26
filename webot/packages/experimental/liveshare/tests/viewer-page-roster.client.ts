/**
 * Test-only client roster of the assembled viewer page.
 *
 * A served viewer page is the owner's own Web shell with the owner's client plugins; this roster is the
 * subset the viewer page specs need: the wire plugin, the Gateway, remote access, the Session/Workspace controllers,
 * Session status, the menu service, presentation plugins, and the Liveshare `./client` face, which mounts the viewer
 * surfaces when the carrier names a share. Every row is the package's own `/client` face registered as a module-table
 * factory. It must be imported only after {@link prepareViewerRemoteFaces} answered the generated
 * `/remote` faces these plugins import.
 *
 * @module @webot/experimental-liveshare/tests/viewer-page-roster
 */

import * as apiGateway from '@webot/api-gateway/client'
import * as apiRemoteAccess from '@webot/api-remote-access/client'
import * as apiRemotes from '@webot/api-remotes/client'
import * as apiSessionController from '@webot/api-session-controller/client'
import * as apiWorkspaceController from '@webot/api-workspace-controller/client'
import * as clientConnection from '@webot/client-connection/client'
import * as clientFileUpload from '@webot/client-file-upload/client'
import * as clientLocale from '@webot/client-locale/client'
import * as clientModules from '@webot/client-modules/client'
import * as clientResources from '@webot/client-resources/client'
import * as clientShortcuts from '@webot/client-shortcuts/client'
import * as uiAttachment from '@webot/client-ui-attachment/client'
import * as uiChat from '@webot/client-ui-chat/client'
import * as uiContextMenu from '@webot/client-ui-context-menu/client'
import * as uiConversation from '@webot/client-ui-conversation/client'
import * as uiDeliverables from '@webot/client-ui-deliverables/client'
import * as uiFileDrag from '@webot/client-ui-file-drag/client'
import * as uiLayout from '@webot/client-ui-layout/client'
import * as uiRenderer from '@webot/client-ui-renderer/client'
import * as uiSession from '@webot/client-ui-session/client'
import * as uiSessionStatus from '@webot/client-ui-session-status/client'
import * as uiSettings from '@webot/client-ui-settings/client'
import * as uiSidebar from '@webot/client-ui-sidebar/client'
import * as uiSidebarRight from '@webot/client-ui-sidebar-right/client'
import * as uiTheme from '@webot/client-ui-theme/client'
import * as uiTool from '@webot/client-ui-tool/client'
import * as uiTrajectory from '@webot/client-ui-trajectory/client'
import * as uiWorkspace from '@webot/client-ui-workspace/client'
import * as typertRegistry from '@webot/typert-registry/client'
import * as liveshare from '../src/client/index.ts'

/** One module-table row: the entry id the Loader creates, and that plugin's client exports. */
export interface ViewerPageRosterRow {
  readonly id: string
  readonly exports: Readonly<Record<string, unknown>>
}

/** Entry id of the module-system bootstrap whose exports the facade hands to the module system. */
export const VIEWER_PAGE_BOOTSTRAP_ID = '@webot/client-modules'

/** The viewer page roster; Cordis composes these entries by service injection, so order is irrelevant. */
export const VIEWER_PAGE_ROSTER: readonly ViewerPageRosterRow[] = [
  { id: '@webot/typert-registry', exports: typertRegistry },
  { id: '@webot/experimental-liveshare', exports: liveshare },
  { id: VIEWER_PAGE_BOOTSTRAP_ID, exports: clientModules },
  { id: '@webot/client-connection', exports: clientConnection },
  { id: '@webot/api-gateway', exports: apiGateway },
  { id: '@webot/api-remote-access', exports: apiRemoteAccess },
  { id: '@webot/api-remotes', exports: apiRemotes },
  { id: '@webot/api-session-controller', exports: apiSessionController },
  { id: '@webot/api-workspace-controller', exports: apiWorkspaceController },
  { id: '@webot/client-file-upload', exports: clientFileUpload },
  { id: '@webot/client-locale', exports: clientLocale },
  { id: '@webot/client-resources', exports: clientResources },
  { id: '@webot/client-shortcuts', exports: clientShortcuts },
  { id: '@webot/client-ui-renderer', exports: uiRenderer },
  { id: '@webot/client-ui-theme', exports: uiTheme },
  { id: '@webot/client-ui-settings', exports: uiSettings },
  { id: '@webot/client-ui-layout', exports: uiLayout },
  { id: '@webot/client-ui-session', exports: uiSession },
  { id: '@webot/client-ui-session-status', exports: uiSessionStatus },
  { id: '@webot/client-ui-sidebar', exports: uiSidebar },
  { id: '@webot/client-ui-conversation', exports: uiConversation },
  { id: '@webot/client-ui-chat', exports: uiChat },
  { id: '@webot/client-ui-context-menu', exports: uiContextMenu },
  { id: '@webot/client-ui-tool', exports: uiTool },
  { id: '@webot/client-ui-attachment', exports: uiAttachment },
  { id: '@webot/client-ui-file-drag', exports: uiFileDrag },
  { id: '@webot/client-ui-sidebar-right', exports: uiSidebarRight },
  { id: '@webot/client-ui-trajectory', exports: uiTrajectory },
  { id: '@webot/client-ui-deliverables', exports: uiDeliverables },
  { id: '@webot/client-ui-workspace', exports: uiWorkspace },
]
