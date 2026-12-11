import { Link } from "@tanstack/react-router";
import useGetConfig from "@/hooks/queries/config/use-get-config";

type LogoProps = {
  className?: string;
};

export function Logo({ className = "" }: LogoProps) {
  const { data: config } = useGetConfig();
  const branding = config?.branding;
  const lightThemeLogo = branding?.logoLightUrl ?? "/logo-dark.svg";
  const darkThemeLogo = branding?.logoDarkUrl ?? "/logo-light.svg";
  const appName = branding?.appName ?? "Kaneo";

  return (
    <Link to="/dashboard" className={`w-auto ${className}`}>
      <img
        src={lightThemeLogo}
        alt={appName}
        className="h-6 w-auto dark:hidden"
      />
      <img
        src={darkThemeLogo}
        alt={appName}
        className="hidden h-6 w-auto dark:block"
      />
    </Link>
  );
}
