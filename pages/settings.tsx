import { SettingsFlow, UiNode, UpdateSettingsFlowBody } from "@ory/kratos-client"
import { AxiosError } from "axios"
import type { NextPage } from "next"
import Head from "next/head"
import { useRouter } from "next/router"
import { useCallback, useEffect, useMemo, useState } from "react"

import { Flow, Messages } from "../pkg"
import { handleFlowError } from "../pkg/errors"
import ory from "../pkg/sdk"
import { KernLogo } from "@/pkg/ui/Icons"
import { hasSavedFullName, prepareNodes } from "@/util/helper-functions"
import { WebSocketsService } from "@/submodules/react-components/hooks/web-socket/WebSocketsService"
import {
    fetchHydraConnectedApplicationsForCurrentUser,
    getAllActiveAdminMessages,
    getUserInfoExtended,
    revokeHydraOAuth2GrantsForClient,
} from "@/util/data-fetch"
import { HydraConnectedApplication } from "@/util/hydra-connected-applications.helper"
import SettingsConnectedApplications, { ConnectedApplicationsLoadStateEnum } from "@/pages/SettingsConnectedApplications"
import { useWebsocket } from "@/submodules/react-components/hooks/web-socket/useWebsocket"
import { Application, CurrentPage } from "@/submodules/react-components/hooks/web-socket/constants"
import { AdminMessage } from "@/submodules/react-components/types/admin-messages"
import { postProcessAdminMessages } from "@/submodules/react-components/helpers/admin-messages-helper"
import AdminMessages from "@/submodules/react-components/components/AdminMessages"
import { useTranslation } from "react-i18next"
import AutoLogoutProgressBar from "@/submodules/react-components/components/AutoLogoutProgressBar"

const Settings: NextPage = () => {
  const [initialFlow, setInitialFlow]: any = useState<SettingsFlow>()
  const [changedFlow, setChangedFlow]: any = useState<SettingsFlow>()
  const [containsTotp, setContainsTotp] = useState<boolean>(false)
  const [containsBackupCodes, setContainsBackupCodes] = useState<boolean>(false)
  const [isOidc, setIsOidc] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [activeAdminMessages, setActiveAdminMessages] = useState<AdminMessage[]>([]);
  const [isOidcInvitation, setIsOidcInvitation] = useState(false);
  const [backButtonDisabled, setBackButtonDisabled] = useState(false);
  const [messages, setMessages] = useState<any>(null);
  // Get ?flow=... from the URL
  const router = useRouter()
  const { flow: flowId, return_to: returnTo } = router.query
  const { t, i18n } = useTranslation('settings');
  const [language, setLanguage] = useState<string | undefined>(undefined);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showAuthenticator, setShowAuthenticator] = useState<boolean>(false);
  const [loadPage, setLoadPage] = useState<boolean>(false);
  const [canShow, setCanShow] = useState<boolean>(false);
  const [connectedApps, setConnectedApps] = useState<HydraConnectedApplication[]>([]);
  const [connectedAppsLoadState, setConnectedAppsLoadState] = useState<ConnectedApplicationsLoadStateEnum>(ConnectedApplicationsLoadStateEnum.IDLE);
  const [connectedAppsLoadError, setConnectedAppsLoadError] = useState("");
  const [revokingClientId, setRevokingClientId] = useState<string | null>(null);
  const [revokeNotice, setRevokeNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    if (loadPage) return;
    setTimeout(() => {
      setLoadPage(true);
      const emailButtonVal = (document.querySelector('input[name="traits.email"]') as HTMLInputElement)?.value;
      const firstNameButtonVal = (document.querySelector('input[name="traits.name.first"]') as HTMLInputElement)?.value;
      const lastNameButtonVal = (document.querySelector('input[name="traits.name.last"]') as HTMLInputElement)?.value;
      if (firstNameButtonVal !== "" && lastNameButtonVal !== "" && firstNameButtonVal !== undefined && lastNameButtonVal !== undefined && emailButtonVal !== "" && emailButtonVal !== undefined && flowId) {
        setShowPassword(true);
        document.querySelector('button[value="profile"]')?.setAttribute("class", "hidden");
        setTimeout(() => {
          const existsPassword = document.querySelector('input[name="password"]') !== null;
          if (!existsPassword) {
            document.querySelector('button[value="profile"]')?.setAttribute("class", "block");
          }
        }, 100);
      }
    }, 1000);
  }, [loadPage, flowId]);

  useEffect(() => {
    getUserInfoExtended((res) => {
      setUser(res);
      if (res) {
        if (res?.organizationId) {
          if (WebSocketsService.getConnectionOpened()) return;
          WebSocketsService.setConnectionOpened(true);
          WebSocketsService.initWsNotifications();
        }
        setLanguage(res?.languageDisplay);
        if (res?.autoLogoutMinutes) {
          localStorage.setItem("comesFromEntry", "true");
        }
      }
    });
  }, []);

  useEffect(() => {
    refetchAdminMessagesAndProcess();
  }, []);

  const handleWebsocketNotification = useCallback((msgParts: string[]) => {
    if (msgParts[1] == 'admin_message') {
      refetchAdminMessagesAndProcess();
    }
  }, []);

  function refetchAdminMessagesAndProcess() {
    getAllActiveAdminMessages((res) => setActiveAdminMessages(postProcessAdminMessages(res)));
  }

  useWebsocket(user?.organizationId, Application.ENTRY, CurrentPage.ENTRY_LAYOUT, handleWebsocketNotification)

  useEffect(() => {
    if (!language) return;
    i18n.changeLanguage(language);
  }, [language, i18n]);

  useEffect(() => {
    // If the router is not ready yet, or we already have a flow, do nothing.
    if (!router.isReady || initialFlow) {
      return
    }

    // If ?flow=.. was in the URL, we fetch it
    if (flowId) {
      ory
        .getSettingsFlow({ id: String(flowId) })
        .then(({ data }) => {
          setInitialFlow(data)
        })
        .catch(handleFlowError(router, "settings", setInitialFlow))
      return
    }

    // Otherwise we initialize it
    ory
      .createBrowserSettingsFlow({
        returnTo: returnTo ? String(returnTo) : undefined,
      })
      .then(({ data }) => {
        setInitialFlow(data)
      })
      .catch(handleFlowError(router, "settings", setInitialFlow))
  }, [flowId, router, router.isReady, returnTo, initialFlow])

  // After linking/unlinking a social sign-in provider Kratos redirects back to /auth/settings?flow=...
  // with "Your changes have been saved" (1050001). That redirect must not be treated like the
  // post-recovery/invitation onboarding, which is also identified by the presence of ?flow=...
  const isProviderLinkReturn = useMemo(() => {
    if (!flowId || !initialFlow) return false;
    const flowMessages: any[] = initialFlow.ui.messages ?? [];
    return initialFlow.state === "success"
      && flowMessages.some((message: any) => message.id === 1050001)
      && !flowMessages.some((message: any) => message.id === 1060001)
      && initialFlow.ui.nodes.some((node: UiNode) => node.group === "oidc");
  }, [flowId, initialFlow]);

  useEffect(() => {
    if (!initialFlow || !loadPage) return;
    initialFlow.ui.nodes = prepareNodes(initialFlow);
    const checkIfTotp = initialFlow.ui.nodes.find((node: UiNode) => node.group === "totp");
    const checkIfBackupCodes = initialFlow.ui.nodes.find((node: UiNode) => node.group === "lookup_secret");
    if (checkIfTotp) {
      setContainsTotp(true);
    }
    if (checkIfBackupCodes) {
      setContainsBackupCodes(true);
    }
    setChangedFlow(initialFlow)

    //prevent password change option display if sso
    setTimeout(() => {
      if (["microsoft"].includes(initialFlow.identity.metadata_public?.registration_scope?.provider_id)) {
        initialFlow.ui.nodes = initialFlow.ui.nodes.filter((node: UiNode) => node.group !== "password");
        setIsOidc(true);
        setCanShow(true);
        if (initialFlow.identity.metadata_public?.registration_scope?.invitation_sso) {
          setIsOidcInvitation(true);
        }
        const provider = initialFlow.identity.metadata_public?.registration_scope?.provider_id;
      }
      else {
        setIsOidc(false);
        setCanShow(true);
      }
    }, 100);
  }, [initialFlow, loadPage])

  useEffect(() => {
    if (!changedFlow || !initialFlow || !loadPage) return;
    if (isProviderLinkReturn) {
      setBackButtonDisabled(false);
      return;
    }
    const firstNameButtonVal = (document.querySelector('input[name="traits.name.first"]') as HTMLInputElement)?.value;
    const lastNameButtonVal = (document.querySelector('input[name="traits.name.last"]') as HTMLInputElement)?.value;
    if (isOidc && isOidcInvitation) {
      if ((firstNameButtonVal === "" || lastNameButtonVal === "" || firstNameButtonVal === undefined || lastNameButtonVal === undefined) && flowId) {
        setBackButtonDisabled(true);
      } else {
        setBackButtonDisabled(false);
      }
    } else {
      const emailButtonVal = (document.querySelector('input[name="traits.email"]') as HTMLInputElement)?.value;
      const passwordButtonVal = (document.querySelector('input[name="password"]') as HTMLInputElement)?.value;
      if (firstNameButtonVal !== "" && lastNameButtonVal !== "" && firstNameButtonVal !== undefined && lastNameButtonVal !== undefined) {
        setShowPassword(true);
        if (flowId && !isOidc) {
          document.querySelector('button[value="profile"]')?.setAttribute("class", "hidden");
        }
      }
      if (firstNameButtonVal !== "" && lastNameButtonVal !== "" && passwordButtonVal !== "" && passwordButtonVal !== undefined) {
        setShowAuthenticator(true);
      }
      if ((firstNameButtonVal === "" || lastNameButtonVal === "" || emailButtonVal === "" || passwordButtonVal === "" || firstNameButtonVal === undefined || lastNameButtonVal === undefined || emailButtonVal === undefined || passwordButtonVal === undefined) && flowId) {
        setBackButtonDisabled(true);
      } else {
        setBackButtonDisabled(false);
      }
    }
  }, [isOidc, isOidcInvitation, initialFlow, changedFlow, flowId, loadPage, isProviderLinkReturn]);

  useEffect(() => {
    if (!changedFlow) return;
    if (changedFlow.ui.messages) {
      const messagesCopy = [...initialFlow.ui.messages];
      const messagesMapped = messagesCopy.map((message: any) => {
        if (flowId) {
          if (message.id === 1060001 && isOidc && isOidcInvitation) {
            return { ...message, id: 1060001 + 'a' };
          }
          if (message.id === 1050001 && showPassword && !isProviderLinkReturn) {
            return { ...message, id: 1050001 + 'a' };
          }
          if (message.id === 1060001 && !isOidc && !isOidcInvitation) {
            return { ...message, id: 1060001 + 'b' };

          }
        }
        return message;
      });
      setMessages(messagesMapped);
    }
  }, [changedFlow, isOidc, isOidcInvitation, showPassword, flowId, isOidc, isProviderLinkReturn])

  const loadConnectedApplications = useCallback(
    async () => {
      setConnectedAppsLoadState(ConnectedApplicationsLoadStateEnum.LOADING);
      setConnectedAppsLoadError("");
      try {
        const list = await fetchHydraConnectedApplicationsForCurrentUser();
        setConnectedApps(list);
        setConnectedAppsLoadState(ConnectedApplicationsLoadStateEnum.SUCCESS);
      } catch (e) {
        setConnectedAppsLoadState(ConnectedApplicationsLoadStateEnum.ERROR);
        setConnectedAppsLoadError(
          e instanceof Error && e.message ? e.message : t("hydraRevoke.loadError"),
        );
      }
    },
    [t],
  );

  useEffect(() => {
    if (!canShow) return;
    void loadConnectedApplications();
  }, [canShow, loadConnectedApplications]);

  const handleRevokeOAuth2ForClient = useCallback(
    async (clientId: string, clientName: string) => {
      setRevokingClientId(clientId);
      setRevokeNotice(null);
      try {
        await revokeHydraOAuth2GrantsForClient(clientId);
        setRevokeNotice({ type: "success", message: t("hydraRevoke.revokeSuccess", { name: clientName }) });
        await loadConnectedApplications();
      } catch (e) {
        setRevokeNotice({
          type: "error",
          message: e instanceof Error && e.message ? e.message : t("hydraRevoke.revokeError"),
        });
      } finally {
        setRevokingClientId(null);
      }
    },
    [t, loadConnectedApplications],
  );

  const onSubmit = (values: UpdateSettingsFlowBody) =>
    ory
      .updateSettingsFlow({
        flow: String(initialFlow?.id),
        updateSettingsFlowBody: values,
      })
      .then(({ data }) => {
        // The settings have been saved and the flow was updated. Let's show it to the user!
        setInitialFlow(data)
      })
      .catch(handleFlowError(router, "settings", setInitialFlow))
      .catch(async (err: AxiosError) => {
        // If the previous handler did not catch the error it's most likely a form validation error
        if (err.response?.status === 400) {
          // Yup, it is!
          setInitialFlow(err.response?.data)
          return
        }

        return Promise.reject(err)
      })


  useEffect(() => {
    if (backButtonDisabled || !changedFlow || !changedFlow.ui.messages || !flowId || isProviderLinkReturn) return;
    const messagesCopy = [...changedFlow.ui.messages];
    const messagesMapped = messagesCopy.map((message: any) => {
      if (message.id === 1050001 && !isOidc && showPassword && !backButtonDisabled) {
        router.push('/cognition');
        return { ...message, id: '1050001ab' };
      }
      return message;
    });
    setMessages(messagesMapped);
  }, [backButtonDisabled, changedFlow, flowId, isOidc, showPassword, isProviderLinkReturn]);

  return (
    <>
      <Head>
        <title>
          {t('title')}
        </title>
        <meta name="description" content="NextJS + React + Vercel + Ory" />
      </Head>
      <div className="app-container">
        <KernLogo />
        {(language && loadPage) && <div id="settings">
          <h2 className="title">{t('heading')}</h2>
          <div className="form-container">
            <Messages messages={messages} />
            <h3 className="subtitle">{t('subtitle')}</h3>
            <Flow
              hideGlobalMessages
              onSubmit={onSubmit}
              only="profile"
              flow={changedFlow}
            />
          </div>

          {(!isOidc && canShow) && <>
            {((flowId && showPassword) || !flowId) && (
              <div className="form-container">
                <h3 className="subtitle">{!flowId ? t('changePassword') : t('setPassword')}</h3>
                <Flow
                  hideGlobalMessages
                  onSubmit={onSubmit}
                  only="password"
                  flow={changedFlow}
                />
              </div>
            )}
          </>}

          {showAuthenticator && <>
            {containsBackupCodes ? <div className="form-container">
              <h3 className="subtitle">{t('backUpCodes')}</h3>
              <p>{t('backUpCodesDescription')}</p>
              <Flow
                hideGlobalMessages
                onSubmit={onSubmit}
                only="lookup_secret"
                flow={changedFlow}
              />
            </div> : <> </>}

            {containsTotp ? <div className="form-container">
              <h3 className="subtitle">{t('totpAuthenticator')}</h3>
              <p>{t('addTotpAuthenticator')}
                {t('popularAuthenticatorApps')} <a href="https://www.lastpass.com" target="_blank">LastPass</a>{t('and')} Google
                Authenticator (<a href="https://apps.apple.com/us/app/google-authenticator/id388497605"
                  target="_blank">iOS</a>, <a
                    href="https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2&hl=en&gl=US"
                    target="_blank">Android</a>).
              </p>
              <Flow
                hideGlobalMessages
                onSubmit={onSubmit}
                only="totp"
                flow={changedFlow}
              />
            </div> : <> </>}
          </>}

          {(!isOidc && canShow && (!flowId || isProviderLinkReturn)) && changedFlow?.ui.nodes.some((node: UiNode) => node.group === "oidc") && (
            <div className="form-container">
              <h3 className="subtitle">{t('linkedAccounts')}</h3>
              <p>{t('linkedAccountsDescription')}</p>
              <Flow
                hideGlobalMessages
                onSubmit={onSubmit}
                only="oidc"
                flow={changedFlow}
              />
            </div>
          )}

          {(isOidc && isOidcInvitation) ? <div className="form-container">
            <Flow
              hideGlobalMessages
              onSubmit={onSubmit}
              only="oidc"
              flow={changedFlow}
            />
          </div> : <> </>}

          {/* Only users with connected apps see the section; keep it after revoking the last one so the notice stays visible. */}
          {canShow && (connectedApps.length > 0 || revokeNotice) &&
            <SettingsConnectedApplications
              applications={connectedApps}
              loadState={connectedAppsLoadState}
              loadError={connectedAppsLoadError}
              revokingClientId={revokingClientId}
              revokeNotice={revokeNotice}
              onRevoke={handleRevokeOAuth2ForClient}
              onRetryLoad={loadConnectedApplications}
            />
          }

          <div className="link-container">
            <button className="link disabled:opacity-50 disabled:cursor-not-allowed" disabled={backButtonDisabled || !hasSavedFullName(changedFlow)} onClick={() => {
              router.push("/cognition")
            }}>{t('back')}</button>
          </div>
        </div>}
      </div>
      <div className="img-container">
      </div>
      {(language && loadPage) && <AutoLogoutProgressBar className='absolute right-2 top-2' autoLogoutMinutes={user?.autoLogoutMinutes} label={t("overview.remainingTime")} comesFromEntry={true} />}
      <AdminMessages
        adminMessages={activeAdminMessages}
        setActiveAdminMessages={setActiveAdminMessages} />
    </>
  )
}

export default Settings
