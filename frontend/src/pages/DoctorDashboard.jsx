import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import AIHealthReport from '../components/Messaging/AIHealthReport';
import DashboardLayout from '../components/Layout/DashboardLayout';
import VitalsWidget from '../components/Widgets/VitalsWidget';
import VitalsChart from '../components/Charts/VitalsChart';
import DiagnosticsWidget from '../components/Widgets/DiagnosticsWidget';
import AlertsWidget from '../components/Widgets/AlertsWidget';
import VitalsDetailModal from '../components/Widgets/VitalsDetailModal';
import PredictiveRiskWidget from '../components/Widgets/PredictiveRiskWidget';
import HistoryWidget from '../components/Widgets/HistoryWidget';
import AstronautProfileCard from '../components/Widgets/AstronautProfileCard';
import Card from '../components/Common/Card';
import { astronauts } from '../utils/astronauts';
import { alertLevelFrom, flaggedKeysFromFeatures } from '../utils/vitalSeverity';
import WorkflowCenter from '../components/Widgets/WorkflowCenter';
import NotificationBell from '../components/Notifications/NotificationBell';
import { useDoctorNotifications } from '../hooks/useDoctorNotifications';
import './DoctorDashboard.css';
import { API_URL, ENGINE_URL } from '../config';

const BACKEND_URL = API_URL;

const SectionHeader = ({ index, title, subtitle }) => (
    <div className="doc-col-full doc-section-head">
        <span className="doc-section-index">{index}</span>
        <div className="doc-section-text">
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
        </div>
        <span className="doc-section-line" aria-hidden="true" />
    </div>
);

const riskTone = (label) => (
    label === 'HIGH RISK' ? 'is-high' : label === 'MONITOR CLOSELY' ? 'is-medium' : 'is-ok'
);

const DoctorDashboard = () => {
    const [selectedAstronaut, setSelectedAstronaut] = useState(astronauts[0]);
    const [vitals, setVitals] = useState(null);
    const [riskData, setRiskData] = useState({});
    const [anomalyData, setAnomalyData] = useState({});
    const [history, setHistory] = useState({ heart_rate: [], spo2: [], bp: [], temperature: [], hrv: [], respiratory_rate: [] });
    const [alerts, setAlerts] = useState([]);
    const [incidents, setIncidents] = useState([]);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Notification centre: polls the existing doctor endpoints (see hooks/useDoctorNotifications.js).
    const {
        notifications,
        unreadCount,
        unreadCritical,
        statusById,
        loading: notificationsLoading,
        error: notificationsError,
        partialFailures,
        lastUpdated: notificationsUpdated,
        alertTick,
        markRead,
        markAllRead,
        refresh: refreshNotifications
    } = useDoctorNotifications();

    // Incident that was opened from a notification (scrolled to + highlighted).
    const [focusRequest, setFocusRequest] = useState(null);
    const [highlightedIncident, setHighlightedIncident] = useState(null);
    const highlightTimer = useRef(null);

    useEffect(() => {
        let cancelled = false;

        const loadIncidents = async () => {
            try {
                const res = await axios.get(`${BACKEND_URL}/api/doctor/incidents`, {
                    params: { astronaut_id: selectedAstronaut.id },
                    timeout: 10000
                });

                if (!cancelled) {
                    setIncidents(Array.isArray(res.data?.incidents) ? res.data.incidents : []);
                }
            } catch (err) {
                console.error('Incidents unavailable:', err);
            }
        };

        loadIncidents();
        const timer = setInterval(loadIncidents, 30000);

        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [selectedAstronaut.id]);

    useEffect(() => {
        let cancelled = false;
        let cursor = 0;
        let cachedTicks = [];
        let inFlight = false;
        let timer = null;

        setLoading(true);
        setError('');
        setVitals(null);
        setRiskData({});
        setAnomalyData({});
        setHistory({
            heart_rate: [],
            spo2: [],
            bp: [],
            temperature: [],
            hrv: [],
            respiratory_rate: []
        });

        const loadAstronautData = async () => {
            if (cancelled || inFlight) return;

            inFlight = true;
            let nextDelay = 2000;

            try {
                const response = await axios.get(
                    `${ENGINE_URL}/api/v1/live/ticks`,
                    {
                        params: {
                            astronaut_id: selectedAstronaut.id,
                            since_seq: cursor,
                            limit: cursor === 0 ? 5000 : 500
                        },
                        withCredentials: false,
                        timeout: 10000
                    }
                );

                if (cancelled) return;

                const data = response.data || {};
                const incoming = Array.isArray(data.ticks) ? data.ticks : [];

                if (data.gap_detected || cursor === 0) {
                    cachedTicks = incoming.slice(-50);
                } else if (incoming.length) {
                    cachedTicks = [...cachedTicks, ...incoming].slice(-50);
                }

                cursor = Number(data.next_since_seq ?? cursor);

                if (data.has_more) {
                    nextDelay = 0;
                }

                if (!cachedTicks.length) {
                    setError(`No telemetry data available for ${selectedAstronaut.id}.`);
                    return;
                }

                setError('');

                const recentTicks = cachedTicks;
                const latest = recentTicks[recentTicks.length - 1];
                const values = latest.vitals || {};
                const intelligence = latest.intelligence || {};

                const mappedVitals = {
                    heart_rate: values.heart_rate_bpm ?? null,
                    spo2: values.spo2_pct ?? null,
                    temperature: values.skin_temp_c ?? null,
                    hrv: values.hrv_ms ?? null,
                    respiratory_rate: values.resp_rate_bpm ?? null,
                    timestamp: latest.timestamp,
                    astronaut_id: selectedAstronaut.id
                };

                const heartHistory = recentTicks.map(t => ({
                    timestamp: t.timestamp,
                    value: t.vitals?.heart_rate_bpm
                })).filter(item => item.value != null);

                const spo2History = recentTicks.map(t => ({
                    timestamp: t.timestamp,
                    value: t.vitals?.spo2_pct
                })).filter(item => item.value != null);

                const hrvHistory = recentTicks.map(t => ({
                    timestamp: t.timestamp,
                    value: t.vitals?.hrv_ms
                })).filter(item => item.value != null);

                const respiratoryHistory = recentTicks.map(t => ({
                    timestamp: t.timestamp,
                    value: t.vitals?.resp_rate_bpm
                })).filter(item => item.value != null);

                const isAnomaly = Boolean(
                    intelligence.hybrid_anomaly ||
                    intelligence.stat_anomaly ||
                    intelligence.ml_anomaly ||
                    intelligence.trend_drift ||
                    latest.trigger_alert
                );

                const score = intelligence.anomaly_score ?? 0;

                setVitals(mappedVitals);

                setHistory({
                    heart_rate: heartHistory,
                    spo2: spo2History,
                    bp: [],
                    temperature: recentTicks.map(t => ({
                        timestamp: t.timestamp,
                        value: t.vitals?.skin_temp_c
                    })).filter(item => item.value != null),
                    hrv: hrvHistory,
                    respiratory_rate: respiratoryHistory
                });

                setAnomalyData({
                    is_anomaly: isAnomaly,
                    anomaly_score: score
                });

                setRiskData({
                    risk_label: latest.trigger_alert
                        ? 'HIGH RISK'
                        : isAnomaly
                            ? 'MONITOR CLOSELY'
                            : 'NOMINAL',
                    probabilities: {},
                    top_features: Object.entries(intelligence.zscores || {})
                        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
                        .slice(0, 3)
                        .map(([key]) => key)
                });

            } catch (err) {
                if (!cancelled) {
                    console.error('Failed to load astronaut telemetry:', err);
                    setError('Unable to connect to the Health Intelligence Engine.');
                }
            } finally {
                inFlight = false;

                if (!cancelled) {
                    setLoading(false);
                    timer = setTimeout(loadAstronautData, nextDelay);
                }
            }
        };

        loadAstronautData();

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [selectedAstronaut]);

    const doctorAlertLevel = alertLevelFrom(
        riskData.risk_label === 'HIGH RISK',
        riskData.risk_label === 'MONITOR CLOSELY'
    );
    const doctorFlaggedKeys = flaggedKeysFromFeatures(riskData.top_features);

    // Incident rows + the triage/escalation state that the notification poller already fetched.
    const enrichedIncidents = useMemo(() => incidents.map(item => {
        const wf = statusById[item.incident_id];
        return wf ? { ...item, triage: wf.triage, escalation: wf.escalation } : item;
    }), [incidents, statusById]);

    // Never show a missing reading as 0: the hologram formats undefined as an em dash.
    const hologramVitals = useMemo(() => (vitals
        ? Object.fromEntries(Object.entries(vitals).map(([key, value]) => [key, value ?? undefined]))
        : undefined), [vitals]);

    // Notification click -> select the astronaut, then scroll to + highlight the incident card.
    const handleNotificationSelect = useCallback((notification) => {
        markRead(notification.key);
        const target = astronauts.find(a => a.id === notification.astronautId);
        if (target) setSelectedAstronaut(prev => (prev.id === target.id ? prev : target));
        setFocusRequest({ incidentId: notification.incidentId, nonce: Date.now() });
    }, [markRead]);

    useEffect(() => {
        if (!focusRequest) return undefined;
        let tries = 0;
        // The card may not exist yet (astronaut switch -> incidents reload), so retry for ~8 s.
        const finder = setInterval(() => {
            tries += 1;
            const el = document.getElementById(`incident-${focusRequest.incidentId}`);
            if (el) {
                clearInterval(finder);
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setHighlightedIncident(focusRequest.incidentId);
                clearTimeout(highlightTimer.current);
                highlightTimer.current = setTimeout(() => setHighlightedIncident(null), 7000);
            } else if (tries >= 40) {
                clearInterval(finder);
            }
        }, 200);
        return () => clearInterval(finder);
    }, [focusRequest]);

    useEffect(() => () => clearTimeout(highlightTimer.current), []);

    const handleIncidentAction = async (incident, action) => {
        const confirmed = window.confirm(
            `Confirm ${action.replaceAll('_', ' ')} for ${incident.incident_id}?`
        );
        if (!confirmed) return;

        try {
            const response = await axios.post(
                `${BACKEND_URL}/api/doctor/incidents/${encodeURIComponent(incident.incident_id)}/actions`,
                { action, actor: 'DOCTOR' },
                { timeout: 35000 }
            );

            // WF03 (n8n) confirms with { accepted: true, persisted: true, new_status }; the backend proxy also adds `success`.
            const data = response.data || {};
            const confirmed = data.success === true
                || (data.accepted === true && data.persisted !== false)
                || Boolean(data.new_status);

            if (confirmed) {
                refreshNotifications();
                // re-read the incident list from the backend so the card shows the persisted status
                axios.get(`${BACKEND_URL}/api/doctor/incidents`, { params: { astronaut_id: selectedAstronaut.id }, timeout: 10000 })
                    .then(res => setIncidents(Array.isArray(res.data?.incidents) ? res.data.incidents : []))
                    .catch(() => {});
                setIncidents(prev => prev.map(item =>
                    item.incident_id === incident.incident_id
                        ? {
                            ...item,
                            status: data.new_status || item.status,
                            updated_at: data.updated_at || data.created_at || new Date().toISOString()
                        }
                        : item
                ));
                alert(`Incident ${incident.incident_id}: ${action} successful.`);
            } else {
                alert(data.message || data.error || 'Incident action was not confirmed by the server.');
            }
        } catch (err) {
            alert(
                err.response?.data?.message ||
                err.response?.data?.error ||
                err.message ||
                'Incident action failed'
            );
            console.error('Incident action failed:', err.response?.data || err);
        }
    };

    const telemetryReady = !loading && !error;
    const profileAlert = doctorAlertLevel === 'high';

    return (
        <DashboardLayout
            title="Medical Operations Dashboard"
            className={doctorAlertLevel === 'high' ? 'critical-alert' : doctorAlertLevel === 'medium' ? 'high-risk-alert' : ''}
            assistantAstronautId={selectedAstronaut.id}
            topNavActions={(
                <NotificationBell
                    notifications={notifications}
                    unreadCount={unreadCount}
                    unreadCritical={unreadCritical}
                    alertTick={alertTick}
                    loading={notificationsLoading}
                    error={notificationsError}
                    partialFailures={partialFailures}
                    lastUpdated={notificationsUpdated}
                    onSelect={handleNotificationSelect}
                    onMarkAllRead={markAllRead}
                    onRefresh={refreshNotifications}
                />
            )}
        >
            {/* 1. Crew overview + astronaut selector */}
            <section className="doc-col-full doc-overview">
                <div>
                    <span className="doc-eyebrow">Medical Officer Console</span>
                    <h2>Crew Health Monitoring</h2>
                    <p>Select an astronaut to view their live health telemetry.</p>
                </div>

                <div className="doc-overview-controls">
                    <div className={`doc-chip ${telemetryReady ? riskTone(riskData.risk_label) : ''}`}>
                        <em>Engine assessment</em>
                        <strong>{telemetryReady ? (riskData.risk_label || 'ANALYZING') : '—'}</strong>
                    </div>
                    <div className="doc-chip">
                        <em>Last telemetry</em>
                        <strong>{vitals?.timestamp ? new Date(vitals.timestamp).toLocaleTimeString() : '—'}</strong>
                    </div>
                    <label className="doc-select">
                        <em>Astronaut</em>
                        <select
                            value={selectedAstronaut.id}
                            onChange={(e) => {
                                const astronaut = astronauts.find(a => a.id === e.target.value);
                                if (astronaut) setSelectedAstronaut(astronaut);
                            }}
                        >
                            {astronauts.map(astronaut => (
                                <option key={astronaut.id} value={astronaut.id}>
                                    {astronaut.id}
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="doc-action-wf">
                    <WorkflowCenter astronautId={selectedAstronaut.id} onRefresh={() => {
                        refreshNotifications();
                        axios.get(BACKEND_URL + '/api/doctor/incidents', { params: { astronaut_id: selectedAstronaut.id } })
                            .then(res => setIncidents(Array.isArray(res.data?.incidents) ? res.data.incidents : []))
                            .catch(() => {});
                    }} />
                    </div>
                </div>
            </section>

            {/* 2-3. Astronaut profile / hologram + live vital signs */}
            <SectionHeader index="01" title="Astronaut Overview & Live Vital Signs" subtitle={`${selectedAstronaut.id} · real-time engine telemetry`} />

            <div className="doc-col-4 doc-stack">
                <AstronautProfileCard
                    astronaut={selectedAstronaut}
                    vitals={telemetryReady ? hologramVitals : undefined}
                    isAlert={profileAlert}
                    alertLevel={doctorAlertLevel}
                    flaggedKeys={doctorFlaggedKeys}
                />
            </div>

            <div className="doc-col-8 doc-stack">
                {loading ? (
                    <div className="doc-state">Loading {selectedAstronaut.id} telemetry...</div>
                ) : error ? (
                    <div className="doc-state is-error" role="alert">{error}</div>
                ) : (
                    <>
                        <VitalsWidget vitals={vitals} onClick={() => setIsModalOpen(true)} alertLevel={doctorAlertLevel} flaggedKeys={doctorFlaggedKeys} />
                        <div className="doc-chart-pair">
                            <Card title="Live Heart Rate Trend">
                                <div className="doc-chart"><VitalsChart data={history.heart_rate} label="Heart Rate (BPM)" color="#ef4444" min={40} max={180} /></div>
                            </Card>
                            <Card title="Live SpO2 Trend">
                                <div className="doc-chart"><VitalsChart data={history.spo2} label="SpO2 (%)" color="#06b6d4" min={80} max={100} /></div>
                            </Card>
                        </div>
                    </>
                )}
            </div>

            {/* 4-5. Medical engine analysis + current health trend assessment */}
            {telemetryReady && (
                <>
                    <SectionHeader index="02" title="Medical Engine Analysis" subtitle="Risk assessment, anomaly detection and short-term trend" />
                    <div className="doc-col-4 doc-stack">
                        <DiagnosticsWidget riskData={riskData} anomalyData={anomalyData} />
                    </div>
                    <div className="doc-col-8 doc-stack">
                        <PredictiveRiskWidget riskData={riskData} anomalyData={anomalyData} history={history} />
                    </div>
                </>
            )}

            {/* 6. Historical engine analysis (follows the selected astronaut) */}
            <SectionHeader index="03" title="Historical Engine Analysis" subtitle="Recorded engine ticks for the selected astronaut" />
            <div className="doc-col-full doc-stack">
                <HistoryWidget astronautId={selectedAstronaut.id} />
            </div>

            {/* 7-8. Medical incidents, review actions and medical orders */}
            <SectionHeader index="04" title="Medical Incidents & Review Actions" subtitle="WF05 escalations are shown on every incident that has one" />
            <div className="doc-col-full doc-stack">
                <AlertsWidget incidents={enrichedIncidents} onAction={handleIncidentAction} highlightedId={highlightedIncident} />
            </div>

            {telemetryReady && (
                <VitalsDetailModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    history={history}
                />
            )}

        </DashboardLayout>
    );
};

export default DoctorDashboard;
