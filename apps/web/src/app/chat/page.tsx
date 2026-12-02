'use client';

import { AppLayout } from '@/layouts/AppLayout';
import ChatInterface from '@/components/chat-interface';
import { useAuth } from '@/contexts/auth';
import { useConversations, type Message } from '@/lib/use-conversations';

export default function ChatPage() {
  const { user, signOut } = useAuth();
  const { list, activeId, active, requiresAuth, create, select, addMessage, remove } =
    useConversations();

  const handleAddMessage = (msg: Message, targetId?: string) => addMessage(msg, targetId);

  return (
    <AppLayout
      brandName="BioScholar AI"
      brandInitial="B"
      conversations={list}
      activeId={activeId}
      user={user}
      onNewChat={() => {
        create();
      }}
      onSelectConversation={select}
      onDeleteConversation={remove}
      onSignOut={signOut}
    >
      <ChatInterface
        conversation={active}
        requiresAuth={requiresAuth}
        onEnsureConversation={create}
        onAddMessage={handleAddMessage}
      />
    </AppLayout>
  );
}
