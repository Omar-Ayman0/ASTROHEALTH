import React, { useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config';
import { useAuth } from '../../context/AuthContext';
import './AssistantLauncher.css';

// Floating AI assistant: the launcher circle plus the chat panel. Mounted from
// DashboardLayout so every dashboard page carries it, and directly on the
// workspace chooser. The launcher hides while the panel is open.
const AssistantLauncher = ({ astronautId }) => {
    const { user } = useAuth();
    const [isAssistantOpen, setIsAssistantOpen] = useState(false);
    const [assistantMessages, setAssistantMessages] = useState([]);
    const [assistantLoading, setAssistantLoading] = useState(false);

    const sendAssistantMessage = async (content) => {
        if (!content.trim() || assistantLoading) return;

        const question = content.trim();
        const timestamp = new Date().toISOString();

        // The assistant endpoint is doctor/admin only, so astronauts get a clear
        // answer instead of a raw error.
        if (user?.role === 'astronaut') {
            setAssistantMessages(prev => [
                ...prev,
                { sender_role: 'Astronaut', content: question, timestamp },
                {
                    sender_role: 'AI Assistant',
                    content: 'The AI Health Assistant is available to the medical team. A doctor can ask this for you from the Medical Officer console.',
                    timestamp
                }
            ]);
            return;
        }

        setAssistantMessages(prev => [...prev, { sender_role: 'Doctor', content: question, timestamp }]);
        setAssistantLoading(true);

        try {
            const response = await axios.post(
                `${API_URL}/api/doctor/health-assistant`,
                { astronaut_id: astronautId, question },
                { timeout: 95000 }
            );

            const payload = response.data || {};
            const answer =
                payload.answer ||
                payload.response ||
                payload.report ||
                payload.message ||
                payload.findings ||
                payload;

            setAssistantMessages(prev => [...prev, {
                sender_role: 'AI Assistant',
                content: answer,
                timestamp: new Date().toISOString()
            }]);
        } catch (err) {
            const errorMessage =
                err.response?.data?.error ||
                err.message ||
                'Could not contact AI Assistant';

            setAssistantMessages(prev => [...prev, {
                sender_role: 'AI Assistant',
                content: 'Automation error: ' + errorMessage,
                timestamp: new Date().toISOString()
            }]);
        } finally {
            setAssistantLoading(false);
        }
    };

    return (
        <div style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 1000,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '16px'
        }}>
                {isAssistantOpen && (
                    <div style={{
                        width: 'min(450px, calc(100vw - 32px))',
                        boxShadow: '0 0 20px rgba(2, 132, 199, 0.35)',
                        borderRadius: '16px',
                        overflow: 'hidden',
                        border: '1px solid #0284c7'
                    }}>
                        <div style={{
                            padding: '10px 14px',
                            background: 'linear-gradient(145deg, #0891b2 0%, #0284c7 100%)',
                            color: 'white',
                            fontWeight: '700',
                            display: 'flex',
                            justifyContent: 'space-between'
                        }}>
                            <span>AI Health Assistant - {astronautId}</span>

                            <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px'
                            }}>
                                <span style={{ fontSize: '11px' }}>
                                    {assistantLoading ? 'Analyzing...' : 'Ready'}
                                </span>

                                <button
                                    onClick={() => {
                                        if (assistantLoading) return;

                                        if (window.confirm('Are you sure you want to clear this conversation?')) {
                                            setAssistantMessages([]);
                                        }
                                    }}
                                    disabled={assistantLoading}
                                    style={{
                                        background: 'rgba(239, 68, 68, 0.2)',
                                        color: '#fecaca',
                                        border: '1px solid rgba(248, 113, 113, 0.6)',
                                        borderRadius: '6px',
                                        padding: '6px 9px',
                                        fontSize: '11px',
                                        fontWeight: '700',
                                        cursor: 'pointer'
                                    }}
                                >
                                    Clear Chat
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setIsAssistantOpen(false)}
                                    aria-label="Close AI assistant"
                                    title="Close"
                                    style={{
                                        width: '28px',
                                        height: '28px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        background: 'rgba(240, 249, 255, 0.16)',
                                        color: '#f0f9ff',
                                        border: '1px solid rgba(240, 249, 255, 0.45)',
                                        borderRadius: '50%',
                                        fontSize: '15px',
                                        lineHeight: 1,
                                        fontWeight: '700',
                                        cursor: 'pointer'
                                    }}
                                >
                                    &#10005;
                                </button>
                            </div>
                        </div>
                        <div style={{
                            height: '450px',
                            display: 'flex',
                            flexDirection: 'column',
                            background: '#050f1e'
                        }}>
                            <div style={{
                                flex: 1,
                                overflowY: 'auto',
                                padding: '14px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '12px'
                            }}>
                                {assistantMessages.length === 0 && (
                                    <div style={{
                                        margin: 'auto',
                                        textAlign: 'center',
                                        color: '#a9bdd3'
                                    }}>
                                        <div style={{ fontSize: '30px' }}>+</div>
                                        <div style={{ fontWeight: '700' }}>
                                            AI Medical Assistant
                                        </div>
                                        <div style={{ fontSize: '12px', marginTop: '5px' }}>
                                            Ask a health question about the selected astronaut.
                                        </div>
                                    </div>
                                )}

                                {assistantMessages.map((msg, index) => {
                                    const isDoctor = msg.sender_role === 'Doctor';
                                    const isReport = !isDoctor &&
                                        typeof msg.content === 'object' &&
                                        msg.content !== null &&
                                        !Array.isArray(msg.content);

                                    return (
                                        <div key={index} style={{
                                            alignSelf: isDoctor ? 'flex-end' : 'stretch',
                                            maxWidth: isDoctor ? '85%' : '100%',
                                            background: isDoctor ? '#2563eb' : '#0a2440',
                                            color: isDoctor ? '#ffffff' : '#e0f2fe',
                                            padding: '12px',
                                            borderRadius: '12px',
                                            border: isDoctor ? 'none' : '1px solid rgba(34, 211, 238, 0.3)',
                                            boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                                            overflowWrap: 'anywhere'
                                        }}>
                                            <div style={{
                                                fontSize: '10px',
                                                fontWeight: '800',
                                                marginBottom: '8px',
                                                opacity: 0.75,
                                                textTransform: 'uppercase'
                                            }}>
                                                {msg.sender_role} | {new Date(msg.timestamp).toLocaleTimeString()}
                                            </div>

                                            {isReport ? (
                                                <AIHealthReport report={
                                                    msg.content.report ||
                                                    msg.content.answer ||
                                                    msg.content.response ||
                                                    msg.content.data ||
                                                    msg.content
                                                } />
                                            ) : (
                                                <div style={{
                                                    whiteSpace: 'pre-wrap',
                                                    fontSize: '13px',
                                                    lineHeight: 1.6
                                                }}>
                                                    {typeof msg.content === 'string'
                                                        ? msg.content
                                                        : JSON.stringify(msg.content, null, 2)}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}

                                {assistantLoading && (
                                    <div style={{
                                        alignSelf: 'flex-start',
                                        padding: '10px 14px',
                                        background: 'rgba(34, 197, 94, 0.16)',
                                        color: '#86efac',
                                        borderRadius: '10px',
                                        fontSize: '12px',
                                        fontWeight: '700'
                                    }}>
                                        Analyzing astronaut health data...
                                    </div>
                                )}
                            </div>

                            <div style={{
                                padding: '12px',
                                background: '#071a30',
                                borderTop: '1px solid rgba(34, 211, 238, 0.22)'
                            }}>
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        const input = e.currentTarget.elements.assistantQuestion;
                                        if (input.value.trim() && !assistantLoading) {
                                            sendAssistantMessage(input.value);
                                            input.value = '';
                                        }
                                    }}
                                    style={{ display: 'flex', gap: '8px' }}
                                >
                                    <input
                                        name="assistantQuestion"
                                        type="text"
                                        placeholder="Ask AI about astronaut health..."
                                        disabled={assistantLoading}
                                        style={{
                                            flex: 1,
                                            minWidth: 0,
                                            padding: '11px',
                                            border: '1px solid rgba(34, 211, 238, 0.35)',
                                            borderRadius: '8px',
                                            outline: 'none'
                                        }}
                                    />
                                    <button
                                        type="submit"
                                        disabled={assistantLoading}
                                        style={{
                                            padding: '10px 15px',
                                            background: '#0284c7',
                                            color: '#ffffff',
                                            border: 'none',
                                            borderRadius: '8px',
                                            fontWeight: '700',
                                            cursor: assistantLoading ? 'not-allowed' : 'pointer',
                                            opacity: assistantLoading ? 0.6 : 1
                                        }}
                                    >
                                        Send
                                    </button>
                                </form>
                            </div>
                        </div>
                    </div>
                )}
            {!isAssistantOpen && (
                <button
                    type="button"
                    className="doc-assistant-launch"
                    onClick={() => setIsAssistantOpen(true)}
                    aria-label="Open AI Health Assistant"
                    aria-expanded={false}
                >
                    <svg
                        className="doc-assistant-launch-icon"
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <rect x="4" y="8.5" width="16" height="11.5" rx="3.5" />
                        <path d="M12 8.5V5.2" />
                        <circle cx="12" cy="3.9" r="1.3" fill="currentColor" stroke="none" />
                        <circle cx="9.2" cy="13.4" r="1.35" fill="currentColor" stroke="none" />
                        <circle cx="14.8" cy="13.4" r="1.35" fill="currentColor" stroke="none" />
                        <path d="M9.6 16.9h4.8" />
                        <path d="M2.6 12.4v3.6" />
                        <path d="M21.4 12.4v3.6" />
                    </svg>
                    <span className="doc-assistant-launch-label">AI Assistant</span>
                </button>
            )}
        </div>
    );
};

export default AssistantLauncher;
