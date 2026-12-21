import { BrowserRouter, Routes, Route } from 'react-router-dom'
import DashboardLayout from './layouts/DashboardLayout'
import AuthGuard from './components/AuthGuard'
import RequirePermission from './components/RequirePermission'
import { AuthProvider } from './contexts/AuthContext'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import Profile from './pages/Profile'
import Settings from './pages/Settings'
import Forbidden from './pages/Forbidden'
import { AgentList, AgentCreate, AgentDetail, AgentTest, AgentVersions, AgentMonitor } from './pages/agent'
import { ModelList, ModelProviders, ModelCreate, ModelTest } from './pages/model'
import { PromptList, PromptCreate, PromptVersions } from './pages/prompt'
import { KnowledgeList, KnowledgeCreate, KnowledgeDetail, KnowledgeDocuments, KnowledgeSegments, KnowledgeTest } from './pages/knowledge'
import { ToolList, ToolCreate, ToolDetail } from './pages/tool'
import { ConversationList, ConversationDetail } from './pages/conversation'
import { AnalyticsUsage, AnalyticsCosts, AnalyticsEvaluation } from './pages/analytics'
import { SystemUsers, SystemRoles, SystemPermissions, SystemApiKeys, SystemAudit, SystemAlerts, SystemSettings } from './pages/system'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Login Route - Outside DashboardLayout */}
          <Route path="/login" element={<Login />} />

          {/* Main App Routes - Inside DashboardLayout, protected by AuthGuard */}
          <Route path="/" element={<AuthGuard><DashboardLayout /></AuthGuard>}>
            <Route index element={<Dashboard />} />

            {/* User Routes */}
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
            <Route path="403" element={<Forbidden />} />

            {/* Agent Routes */}
            <Route path="agents" element={<RequirePermission permission="agent:list"><AgentList /></RequirePermission>} />
            <Route path="agents/create" element={<RequirePermission permission="agent:create"><AgentCreate /></RequirePermission>} />
            <Route path="agents/:id" element={<RequirePermission permission="agent:list"><AgentDetail /></RequirePermission>} />
            <Route path="agents/:id/edit" element={<RequirePermission permission="agent:update"><AgentCreate /></RequirePermission>} />
            <Route path="agents/:id/test" element={<RequirePermission permission="agent:list"><AgentTest /></RequirePermission>} />
            <Route path="agents/:id/versions" element={<RequirePermission permission="agent:list"><AgentVersions /></RequirePermission>} />
            <Route path="agents/:id/monitor" element={<RequirePermission permission="agent:list"><AgentMonitor /></RequirePermission>} />

            {/* Model Routes */}
            <Route path="models" element={<RequirePermission permission="model:list"><ModelList /></RequirePermission>} />
            <Route path="models/create" element={<RequirePermission permission="model:create"><ModelCreate /></RequirePermission>} />
            <Route path="models/:id/edit" element={<RequirePermission permission="model:update"><ModelCreate /></RequirePermission>} />
            <Route path="models/:id/test" element={<RequirePermission permission="model:list"><ModelTest /></RequirePermission>} />
            <Route path="models/providers" element={<RequirePermission permission="provider:list"><ModelProviders /></RequirePermission>} />

            {/* Prompt Routes */}
            <Route path="prompts" element={<RequirePermission permission="prompt:list"><PromptList /></RequirePermission>} />
            <Route path="prompts/create" element={<RequirePermission permission="prompt:create"><PromptCreate /></RequirePermission>} />
            <Route path="prompts/:id/edit" element={<RequirePermission permission="prompt:update"><PromptCreate /></RequirePermission>} />
            <Route path="prompts/:id/versions" element={<RequirePermission permission="prompt:list"><PromptVersions /></RequirePermission>} />

            {/* Knowledge Routes */}
            <Route path="knowledge" element={<RequirePermission permission="knowledge:list"><KnowledgeList /></RequirePermission>} />
            <Route path="knowledge/create" element={<RequirePermission permission="knowledge:create"><KnowledgeCreate /></RequirePermission>} />
            <Route path="knowledge/:id" element={<RequirePermission permission="knowledge:list"><KnowledgeDetail /></RequirePermission>} />
            <Route path="knowledge/:id/documents" element={<RequirePermission permission="knowledge:list"><KnowledgeDocuments /></RequirePermission>} />
            <Route path="knowledge/:id/segments" element={<RequirePermission permission="knowledge:list"><KnowledgeSegments /></RequirePermission>} />
            <Route path="knowledge/:id/test" element={<RequirePermission permission="knowledge:list"><KnowledgeTest /></RequirePermission>} />

            {/* Tool Routes */}
            <Route path="tools" element={<RequirePermission permission="tool:list"><ToolList /></RequirePermission>} />
            <Route path="tools/create" element={<RequirePermission permission="tool:create"><ToolCreate /></RequirePermission>} />
            <Route path="tools/:id" element={<RequirePermission permission="tool:list"><ToolDetail /></RequirePermission>} />

            {/* Conversation Routes - 仅需登录 */}
            <Route path="conversations" element={<ConversationList />} />
            <Route path="conversations/:id" element={<ConversationDetail />} />

            {/* Analytics Routes - 仅需登录 */}
            <Route path="analytics" element={<AnalyticsUsage />} />
            <Route path="analytics/costs" element={<AnalyticsCosts />} />
            <Route path="analytics/evaluation" element={<AnalyticsEvaluation />} />

            {/* System Routes */}
            <Route path="system/users" element={<RequirePermission permission="user:list"><SystemUsers /></RequirePermission>} />
            <Route path="system/roles" element={<RequirePermission permission="role:list"><SystemRoles /></RequirePermission>} />
            <Route path="system/permissions" element={<RequirePermission permission="permission:list"><SystemPermissions /></RequirePermission>} />
            <Route path="system/api-keys" element={<SystemApiKeys />} />
            <Route path="system/audit" element={<SystemAudit />} />
            <Route path="system/alerts" element={<SystemAlerts />} />
            <Route path="system/settings" element={<SystemSettings />} />
            <Route path="*" element={<div className="p-6 text-center text-muted-foreground">页面开发中...</div>} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
