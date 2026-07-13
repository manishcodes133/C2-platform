// ChannelDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "ChannelDlg.h"


// CChannelDlg dialog

IMPLEMENT_DYNAMIC(CChannelDlg, CDialog)
CChannelDlg::CChannelDlg(TCHAR* pTitle, int nChannel, int nMin, int nMax, CWnd* pParent /*=NULL*/)
	: CDialog(CChannelDlg::IDD, pParent)
	, m_szTitle( pTitle )
	, m_nChannel( nChannel )
	, m_nMin(nMin)
	, m_nMax(nMax)
{
	if ( m_nChannel < m_nMin )
		m_nChannel = m_nMin;
	if ( m_nChannel > m_nMax )
		m_nChannel = m_nMax;
}

CChannelDlg::~CChannelDlg()
{
}

void CChannelDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_CHANNEL, m_nChannel);
	DDV_MinMaxInt(pDX, m_nChannel, m_nMin, m_nMax);
	DDX_Control(pDX, IDC_CHANNEL_SPN, m_spnChannel);
}


BEGIN_MESSAGE_MAP(CChannelDlg, CDialog)
END_MESSAGE_MAP()


// CChannelDlg message handlers

BOOL CChannelDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	SetWindowText( m_szTitle );
	m_spnChannel.SetRange( m_nMin, m_nMax );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}
