"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, PanelLeftIcon } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail
} from "@web/components/ui/sidebar";
import { useSidebar } from "@web/components/ui/sidebar";

function normalizePath(pathname: string) {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function GlobalSidebar() {
  const pathname = normalizePath(usePathname() ?? "");
  const homeActive = pathname === "" || pathname === "/";
  const { toggleSidebar } = useSidebar();

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarContent className="pt-2">
        <SidebarGroup className="py-0">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Toggle sidebar"
                onClick={toggleSidebar}
                className="text-sidebar-foreground/75 [&>svg]:text-sidebar-foreground/55"
              >
                <PanelLeftIcon />
                <span>Toggle sidebar</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={homeActive}
                tooltip="Home"
                render={<Link href="/" />}
              >
                <Home />
                <span>Home</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
